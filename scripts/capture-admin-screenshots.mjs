import { chromium } from "@playwright/test";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const BASE = "http://localhost:3000";
const EMAIL = process.env.TEST_ADMIN_EMAIL;
const PASSWORD = process.env.TEST_ADMIN_PASSWORD;
const OUT = "docs/screenshots";

// 공개 이미지에 실제 이름이 남지 않도록 supabase/seed.sql의 가짜 근무자만 보여준다.
const SEED_WORKERS = ["김조교", "이조교", "박코치"];
const REVIEW_WORKER = "박코치";

if (!EMAIL || !PASSWORD) throw new Error("TEST_ADMIN_EMAIL / TEST_ADMIN_PASSWORD 없음");

async function login(page) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[type="email"]', EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(worker|admin)\//, { timeout: 30000 });
}

async function captureWorkLogReview(page) {
  await page.goto(`${BASE}/admin/work-logs?year=2026&month=3`);
  await page.getByRole("combobox").filter({ hasText: "전체 근무자" }).click();
  await page.getByRole("option", { name: REVIEW_WORKER, exact: true }).click();
  await page.waitForURL(/workerId=/, { timeout: 30000 });
  await page.waitForFunction(
    (name) => {
      const rows = [...document.querySelectorAll("tbody tr")];
      return rows.length > 0 && rows.every((row) => row.textContent.includes(name));
    },
    REVIEW_WORKER,
    { timeout: 30000 }
  );
  await saveScreenshot(page, "admin-worklog-review");
}

async function capturePayroll(page) {
  await page.goto(`${BASE}/admin/payroll?year=2026&month=2`);
  await page.locator("tbody tr").first().waitFor({ timeout: 30000 });
  await page.locator("tbody tr").evaluateAll((rows, names) => {
    rows
      .filter((row) => !names.some((name) => row.textContent.includes(name)))
      .forEach((row) => (row.style.display = "none"));
  }, SEED_WORKERS);
  await saveScreenshot(page, "admin-payroll");
}

async function saveScreenshot(page, name) {
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log(`OK ${name}.png`);
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 720 },
    deviceScaleFactor: 2,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
  });
  const page = await context.newPage();
  await login(page);
  await captureWorkLogReview(page);
  await capturePayroll(page);
} finally {
  await browser.close();
}
