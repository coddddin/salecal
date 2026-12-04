import assert from "node:assert/strict";
import { test } from "node:test";
import { extractDiscount as d } from "../discount";
import { extractEvents } from "../extract";

test("할인율: 최대 N% 할인 / 최대 N% / 최대 N% 세일", () => {
  assert.equal(d("올리브영이 12월 1일부터 7일까지 올영세일을 열고 최대 70% 할인 혜택을 제공한다."), "최대 70%");
  assert.equal(d("겨울 정기세일 최대 70%"), "최대 70%");
  assert.equal(d("무신사 무진장 블랙프라이데이, 최대 80% 세일"), "최대 80%");
});

test("할인율: 물결표 ~70% (범위 포함)", () => {
  assert.equal(d("11.20~11.30 블랙프라이데이 ~70% 할인"), "최대 70%");
  assert.equal(d("인기 상품 10~60% 할인전"), "최대 60%");
});

test("할인율: 최대가 없으면 'N% 할인', 여러 개면 가장 큰 값을 최대로", () => {
  assert.equal(d("전 상품 30% 할인"), "30% 할인");
  assert.equal(d("뷰티 30% 할인, 패션 50% 할인"), "최대 50%");
});

test("할인율: 최대 값 중 가장 큰 것을 고른다", () => {
  assert.equal(d("브랜드별 최대 50% 할인, 일부 품목은 최대 80% 할인을 제공한다."), "최대 80%");
});

test("쿠폰: 장바구니 쿠폰 / 추가 쿠폰을 하나만 덧붙인다", () => {
  assert.equal(d("최대 80% 할인에 더해 장바구니 쿠폰 10%를 준다."), "최대 80% · 장바구니 쿠폰 10%");
  assert.equal(d("최대 70% 할인 + 추가 10% 쿠폰"), "최대 70% · 추가 쿠폰 10%");
  assert.equal(d("장바구니 쿠폰 10%"), "장바구니 쿠폰 10%");
  assert.equal(d("최대 70% 할인 쿠폰 지급"), "최대 70%"); // 같은 말이라 중복 안 함
});

test("반값, 1+1", () => {
  assert.equal(d("인기 상품을 반값에 판매한다."), "최대 50%");
  assert.equal(d("대표 상품 1+1 행사도 진행된다."), "1+1");
  assert.equal(d("최대 60% 할인과 1+1 증정"), "최대 60%");
  assert.equal(d("한 번에 11+11개 구매"), undefined);
});

test("영어: up to 90% off / 90% off", () => {
  assert.equal(d("Steam Winter Sale: up to 90% off"), "최대 90%");
  assert.equal(d("Save 40% off select titles"), "40% 할인");
});

test("부정: 성장률·증가·점유율은 할인이 아님", () => {
  assert.equal(d("올해 온라인 쇼핑 성장률 22%를 기록했다."), undefined);
  assert.equal(d("이번 행사 거래액은 전년 대비 30% 증가했다."), undefined);
  assert.equal(d("온라인 점유율 35% 1위 업체"), undefined);
  assert.equal(d("방문자가 30% 늘 것으로 기대한다."), undefined);
});

test("부정: 과거·결과 문장(거래액, 매출, 지난해)은 무시", () => {
  assert.equal(d("지난해 올영세일에서는 최대 70% 할인을 진행했다."), undefined);
  assert.equal(d("블랙프라이데이 행사 매출은 최대 80% 할인 효과로 급증했다."), undefined);
  // 같은 글에서 결과 문장 뒤의 올해 안내는 읽는다
  assert.equal(d("지난해 거래액 1조 원을 기록했다. 올해는 최대 60% 할인에 나선다."), "최대 60%");
});

test("부정: 결과 문장의 퍼센트만 있고 이번 할인이 없으면 비움", () => {
  assert.equal(d("무진장 거래액 2배, 전년 동기 대비 50% 성장"), undefined);
});

test("적립·포인트는 다른 할인이 없을 때만", () => {
  assert.equal(d("결제 금액의 1% 적립"), "1% 적립");
  assert.equal(d("포인트 최대 5% 적립 혜택"), "5% 적립");
  assert.equal(d("최대 50% 할인에 포인트 5% 적립"), "최대 50%");
});

test("퍼센트가 아닌 숫자·소수·범위 밖은 무시", () => {
  assert.equal(d("올영세일 12.1~12.7"), undefined);
  assert.equal(d("금리 0.5% 인하"), undefined);
  assert.equal(d("최대 100% 환급"), undefined); // 1~99만
  assert.equal(d(""), undefined);
});

test("공지 줄: 줄바꿈·가운뎃점이 섞여도 읽는다", () => {
  assert.equal(d("올영세일 12.1(화) ~ 12.7(월)\n최대 70% 할인 · 앱 전용 쿠폰"), "최대 70%");
});

test("기사 실문장: 날짜·행사명·할인이 한 문장", () => {
  assert.equal(
    d("컬리는 오는 12월 5일부터 14일까지 '컬리 뷰티페스타'를 열고 최대 40% 할인과 10% 추가 쿠폰을 제공한다고 밝혔다."),
    "최대 40% · 추가 쿠폰 10%",
  );
});

test("최대 40자로 자른다", () => {
  assert.ok((d("최대 70% 할인 + 중복 쿠폰 10%") ?? "").length <= 40);
});

test("extractEvents: 날짜 줄과 뒤따르는 줄에서 할인 읽기, 다른 기간 줄에서는 멈춤", () => {
  const r = extractEvents("올영세일 12.1~12.7\n최대 70% 할인\n무진장 세일 12.10~12.21\n최대 80% 할인", "2026-11-20");
  assert.deepEqual(r.map((x) => [x.title, x.discount]), [["올영세일", "최대 70%"], ["무진장 세일", "최대 80%"]]);
  const none = extractEvents("올영세일 12.1~12.7", "2026-11-20");
  assert.equal(none[0].discount, undefined);
  assert.ok(!("discount" in none[0]));
});
