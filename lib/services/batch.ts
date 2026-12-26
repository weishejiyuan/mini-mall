import { prisma } from '../prisma.ts';
import { assertAdminRole } from '../auth/admin-role.ts';
import { ORDER_STATUS_META } from '../order-status.ts';
import type { OrderStatus } from '../constants.ts';
import { AdminServiceError } from './admin-error.ts';

export type BatchActor = { id: number; role: string } | null | undefined;

export type BatchOperationResult = {
  succeededCount: number;
  skippedCount: number;
  failed: Array<{ id: number; name?: string; reason: string }>;
};

const BATCH_IDS_MESSAGE = 'ids 须为 1～200 个正整数组成的非空数组';

// 纯校验：原始数组长度必须在 1～200 闭区间（去重前判上限），元素均为正整数；返回保序去重后的 ID 列表
export function validateBatchIds(input: unknown): number[] {
  if (
    !Array.isArray(input) ||
    input.length < 1 ||
    input.length > 200 ||
    !input.every((x) => Number.isInteger(x) && x > 0)
  ) {
    throw new AdminServiceError('VALIDATION', BATCH_IDS_MESSAGE);
  }
  return [...new Set(input)];
}

async function runProductShelfBatch(
  actor: BatchActor,
  idsInput: unknown,
  isActive: boolean,
): Promise<BatchOperationResult> {
  assertAdminRole(actor);
  const uniqueIds = validateBatchIds(idsInput);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.product.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true },
    });
    const existingIdSet = new Set(existing.map((row) => row.id));
    const existingIds = uniqueIds.filter((id) => existingIdSet.has(id));

    if (existingIds.length > 0) {
      // 幂等：只改 isActive，不动 priceCents 或 stock；已是目标状态也计入成功
      await tx.product.updateMany({
        where: { id: { in: existingIds } },
        data: { isActive },
      });
    }

    // failed 顺序与去重后的请求 ID 顺序一致；不存在的商品无名称，省略 name 字段
    const failed = uniqueIds
      .filter((id) => !existingIdSet.has(id))
      .map((id) => ({ id, reason: '商品不存在（可能已被删除）' }));

    return {
      succeededCount: existingIds.length,
      skippedCount: failed.length,
      failed,
    };
  }, { maxWait: 15000, timeout: 20000 });
}

export async function batchOnShelfProducts(
  actor: BatchActor,
  idsInput: unknown,
): Promise<BatchOperationResult> {
  return runProductShelfBatch(actor, idsInput, true);
}

export async function batchOffShelfProducts(
  actor: BatchActor,
  idsInput: unknown,
): Promise<BatchOperationResult> {
  return runProductShelfBatch(actor, idsInput, false);
}

function labelOfStatus(status: string): string {
  return ORDER_STATUS_META[status as OrderStatus]?.label ?? status;
}

type OrderTransitionConfig = {
  fromStatus: 'PAID' | 'SHIPPED';
  toStatus: 'SHIPPED' | 'COMPLETED';
  requiredLabel: string;
  actionLabel: string;
  timestampField: 'shippedAt' | 'completedAt';
};

async function runOrderTransitionBatch(
  actor: BatchActor,
  idsInput: unknown,
  config: OrderTransitionConfig,
): Promise<BatchOperationResult> {
  assertAdminRole(actor);
  const uniqueIds = validateBatchIds(idsInput);

  return prisma.$transaction(async (tx) => {
    // ① 事务内先查状态快照，用于生成跳过原因
    const existing = await tx.order.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, status: true },
    });
    const snapshotMap = new Map<number, string>(existing.map((row) => [row.id, row.status]));
    const eligibleIds = uniqueIds.filter((id) => snapshotMap.get(id) === config.fromStatus);

    // ② 带前置状态的 updateMany 原子更新兜底并发，只改命中的订单，绝不覆盖他人已写的 shippedAt
    let updatedCount = 0;
    if (eligibleIds.length > 0) {
      const data =
        config.timestampField === 'shippedAt'
          ? { status: config.toStatus, shippedAt: new Date() }
          : { status: config.toStatus, completedAt: new Date() };
      const res = await tx.order.updateMany({
        where: { id: { in: eligibleIds }, status: config.fromStatus },
        data,
      });
      updatedCount = res.count;
    }

    // SQLite 交互式事务在 Prisma 内串行执行，正常路径 updatedCount === eligibleIds.length；
    // 防御分支：若写入期间出现并发改动导致命中数不一致，重新读取事务内最新状态归类，保证明细准确
    let statusMap = snapshotMap;
    if (updatedCount !== eligibleIds.length) {
      const fresh = await tx.order.findMany({
        where: { id: { in: uniqueIds } },
        select: { id: true, status: true },
      });
      statusMap = new Map<number, string>(fresh.map((row) => [row.id, row.status]));
    }

    const succeededSet = new Set<number>(
      updatedCount === eligibleIds.length
        ? eligibleIds
        : eligibleIds.filter((id) => statusMap.get(id) === config.toStatus),
    );

    // ③ failed 按去重后请求 ID 顺序输出，逐项写明当前状态名与所需状态名
    const failed: Array<{ id: number; reason: string }> = [];
    for (const id of uniqueIds) {
      if (succeededSet.has(id)) continue;
      const currentStatus = statusMap.get(id);
      if (currentStatus === undefined) {
        failed.push({ id, reason: '订单不存在（可能已被删除）' });
      } else {
        failed.push({
          id,
          reason: `当前状态为「${labelOfStatus(currentStatus)}」，需要「${config.requiredLabel}」才能执行${config.actionLabel}`,
        });
      }
    }

    return {
      succeededCount: succeededSet.size,
      skippedCount: failed.length,
      failed,
    };
  }, { maxWait: 15000, timeout: 20000 });
}

export async function batchShipOrders(
  actor: BatchActor,
  idsInput: unknown,
): Promise<BatchOperationResult> {
  return runOrderTransitionBatch(actor, idsInput, {
    fromStatus: 'PAID',
    toStatus: 'SHIPPED',
    requiredLabel: '已支付',
    actionLabel: '发货',
    timestampField: 'shippedAt',
  });
}

export async function batchCompleteOrders(
  actor: BatchActor,
  idsInput: unknown,
): Promise<BatchOperationResult> {
  return runOrderTransitionBatch(actor, idsInput, {
    fromStatus: 'SHIPPED',
    toStatus: 'COMPLETED',
    requiredLabel: '已发货',
    actionLabel: '标记完成',
    timestampField: 'completedAt',
  });
}
