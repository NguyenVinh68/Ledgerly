import { Router } from "express";
import { MAX_AMOUNT, roundMoney } from "../../shared/ledger";
import type { IconKey } from "../../shared/ledger";
import type { Goal, GoalContribution } from "../../shared/types";
import { currentUser, requireAuth } from "../auth/middleware";
import { exec, one, rows, utcToIso, withTransaction, type Queryable } from "../db";
import { ApiError, idParam, notFound, validate } from "../lib/http";
import type { AppContext } from "../lib/context";
import { contributionBody, createGoalBody, updateGoalBody } from "../lib/schemas";

interface GoalRow {
  id: number;
  title: string;
  icon: string;
  color: string;
  target_amount: number;
  saved_amount: number;
  deadline: string | null;
  created_at: string;
}

const GOAL_COLUMNS = "id, title, icon, color, target_amount, saved_amount, deadline, created_at";

export const toGoal = (r: GoalRow): Goal => ({
  id: r.id,
  title: r.title,
  icon: r.icon as IconKey,
  color: r.color,
  targetAmount: r.target_amount,
  savedAmount: r.saved_amount,
  deadline: r.deadline,
  createdAt: utcToIso(r.created_at)!,
});

export const listGoals = async (db: Queryable, userId: number): Promise<Goal[]> =>
  (await rows<GoalRow>(db, `SELECT ${GOAL_COLUMNS} FROM goals WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 200`, [userId])).map(toGoal);

async function fetchGoal(db: Queryable, userId: number, id: number): Promise<Goal | undefined> {
  const row = await one<GoalRow>(db, `SELECT ${GOAL_COLUMNS} FROM goals WHERE id = ? AND user_id = ?`, [id, userId]);
  return row ? toGoal(row) : undefined;
}

export function goalsRouter({ db }: AppContext): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/", async (req, res) => {
    res.json(await listGoals(db, currentUser(req).id));
  });

  router.post("/", async (req, res) => {
    const user = currentUser(req);
    const body = validate(createGoalBody, req.body, "Thông tin mục tiêu chưa hợp lệ.");
    const id = await withTransaction(db, async conn => {
      const result = await exec(conn, "INSERT INTO goals (user_id, title, icon, color, target_amount, saved_amount, deadline) VALUES (?, ?, ?, ?, ?, ?, ?)", [
        user.id,
        body.title,
        body.icon,
        body.color,
        body.targetAmount,
        body.savedAmount,
        body.deadline ?? null,
      ]);
      // Số dư ban đầu cũng được ghi vào nhật ký để "tổng nhật ký = saved_amount" luôn đúng.
      if (body.savedAmount > 0) await exec(conn, "INSERT INTO goal_contributions (goal_id, user_id, amount) VALUES (?, ?, ?)", [result.insertId, user.id, body.savedAmount]);
      return result.insertId;
    });
    res.status(201).json(await fetchGoal(db, user.id, id));
  });

  router.patch("/:id", async (req, res) => {
    const user = currentUser(req);
    const id = idParam(req);
    const body = validate(updateGoalBody, req.body, "Thông tin mục tiêu chưa hợp lệ.");
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [column, value] of [["title", body.title], ["icon", body.icon], ["color", body.color], ["target_amount", body.targetAmount], ["deadline", body.deadline]] as const) {
      if (value !== undefined) (sets.push(`${column} = ?`), params.push(value));
    }
    await exec(db, `UPDATE goals SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`, [...params, id, user.id]);
    const goal = await fetchGoal(db, user.id, id);
    if (!goal) throw notFound("Không tìm thấy mục tiêu.");
    res.json(goal);
  });

  router.delete("/:id", async (req, res) => {
    const user = currentUser(req);
    const result = await exec(db, "DELETE FROM goals WHERE id = ? AND user_id = ?", [idParam(req), user.id]); // nhật ký góp tự xóa theo (CASCADE)
    if (result.affectedRows === 0) throw notFound("Không tìm thấy mục tiêu.");
    res.status(204).end();
  });

  /**
   * Góp (amount > 0) hoặc rút (amount < 0).
   * Dùng SELECT ... FOR UPDATE trong một transaction: hai yêu cầu đồng thời không thể cùng đọc một số dư cũ
   * rồi ghi đè lên nhau (lost update), và số dư không bao giờ xuống âm.
   */
  router.post("/:id/contributions", async (req, res) => {
    const user = currentUser(req);
    const id = idParam(req);
    const { amount } = validate(contributionBody, req.body, "Số tiền chưa hợp lệ.");
    await withTransaction(db, async conn => {
      const goal = await one<{ saved_amount: number }>(conn, "SELECT saved_amount FROM goals WHERE id = ? AND user_id = ? FOR UPDATE", [id, user.id]);
      if (!goal) throw notFound("Không tìm thấy mục tiêu.");
      const next = roundMoney(goal.saved_amount + amount);
      if (next < 0) throw new ApiError(400, `Chỉ có thể rút tối đa ${goal.saved_amount.toLocaleString("vi-VN")} ₫.`, [{ path: "amount", message: "Số tiền rút vượt quá số đã tiết kiệm." }]);
      if (next > MAX_AMOUNT) throw new ApiError(400, "Số tiền quá lớn.", [{ path: "amount", message: "Số tiền quá lớn." }]);
      await exec(conn, "INSERT INTO goal_contributions (goal_id, user_id, amount) VALUES (?, ?, ?)", [id, user.id, amount]);
      await exec(conn, "UPDATE goals SET saved_amount = ? WHERE id = ? AND user_id = ?", [next, id, user.id]);
    });
    res.status(201).json(await fetchGoal(db, user.id, id));
  });

  router.get("/:id/contributions", async (req, res) => {
    const user = currentUser(req);
    const id = idParam(req);
    if (!(await fetchGoal(db, user.id, id))) throw notFound("Không tìm thấy mục tiêu.");
    const list = await rows<{ id: number; amount: number; created_at: string }>(
      db,
      "SELECT id, amount, created_at FROM goal_contributions WHERE goal_id = ? AND user_id = ? ORDER BY id DESC LIMIT 30",
      [id, user.id]
    );
    const body: GoalContribution[] = list.map(r => ({ id: r.id, amount: r.amount, createdAt: utcToIso(r.created_at)! }));
    res.json(body);
  });

  return router;
}
