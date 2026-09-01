import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  WORKER_EMAIL,
  hasCredentials,
  login,
} from "./helpers";

/**
 * 정산 확정 화면.
 * 대기 중인 기록이 남아 있으면 확정이 거부되어야 한다 —
 * 확정 이후에 근무 기록이 승인되면 확정 금액과 실제 기록이 어긋난다.
 * 이 규칙은 009의 finalize_payroll 안에서 강제되며, 여기서는 그 결과가
 * 화면에 제대로 드러나는지를 본다.
 */
test.skip(!hasCredentials, "TEST_* 계정 정보가 없으면 건너뛴다");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const fixtureMemo = "E2E_PAYROLL_PENDING_FIXTURE";
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

let workerId: string;

test.beforeAll(async () => {
  const { data: worker, error: workerError } = await service
    .from("profiles")
    .select("user_id")
    .eq("email", WORKER_EMAIL)
    .single();

  if (workerError || !worker) {
    throw new Error("정산 E2E용 근무자 프로필을 찾을 수 없다");
  }
  workerId = worker.user_id;

  // 실행 순서나 기존 시드에 의존하지 않도록 이 스펙이 대기 기록을 직접 준비한다.
  await service.from("work_logs").delete().eq("memo", fixtureMemo);
  const { error: insertError } = await service.from("work_logs").insert({
    worker_id: workerId,
    work_date: today,
    start_time: "20:05",
    end_time: "20:35",
    duration_hours: 0.5,
    role_type: "assistant",
    memo: fixtureMemo,
    status: "pending",
    applied_hourly_rate: 15000,
    calculated_pay: 7500,
  });

  if (insertError) {
    throw new Error(`정산 E2E 대기 기록 생성 실패: ${insertError.message}`);
  }
});

test.afterAll(async () => {
  await service.from("work_logs").delete().eq("memo", fixtureMemo);
});

test("정산 화면에서 근무자별 집계가 보인다", async ({ page }) => {
  await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  await page.goto("/admin/payroll");

  // 해당 월에 근무 기록이 없으면 표 대신 빈 상태가 뜬다. 어느 쪽이든 화면은 떠야 한다.
  await expect(page.getByRole("heading", { name: "급여 정산" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "CSV 다운로드" }).or(page.getByText(/없습니다|비어/))
  ).toBeVisible();
});

test("대기 중인 기록이 있으면 확정할 수 없다", async ({ page }) => {
  await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  await page.goto("/admin/payroll");

  const finalizeButton = page.getByRole("button", { name: "급여 확정" }).first();
  await expect(finalizeButton).toBeVisible();
  await expect(finalizeButton).toBeDisabled();
});
