import assert from "node:assert/strict";
import { test } from "node:test";
import { displayTitle, shortTitle } from "../../src/lib/display";

test("displayTitle: 알려진 영어 세일 이름은 한국어로, 끝 연도는 제거", () => {
  assert.equal(displayTitle("Winter Sale 2026"), "겨울 할인");
  assert.equal(displayTitle("Spring Sale 2027"), "봄 할인");
  assert.equal(displayTitle("Summer Sale"), "여름 할인");
  assert.equal(displayTitle("Autumn Sale 2026"), "가을 할인");
  assert.equal(displayTitle("Fall Sale"), "가을 할인");
  assert.equal(displayTitle("Next Fest"), "넥스트 페스트");
  assert.equal(displayTitle("Lunar New Year Sale 2027"), "설날 할인");
  assert.equal(displayTitle("Black Friday"), "블랙프라이데이");
});

test("displayTitle: 대소문자 무시, 문장 속 이름도 변환", () => {
  assert.equal(displayTitle("winter sale 2026"), "겨울 할인");
  assert.equal(displayTitle("STEAM SUMMER SALE 2026"), "STEAM 여름 할인");
});

test("displayTitle: 모르는 제목과 한국어 제목은 그대로", () => {
  assert.equal(displayTitle("Mega Bundle"), "Mega Bundle");
  assert.equal(displayTitle("올영세일"), "올영세일");
  assert.equal(displayTitle("올영세일 2026"), "올영세일 2026");
  assert.equal(displayTitle("Mega Bundle 2026"), "Mega Bundle");
  assert.equal(displayTitle("2026"), "2026");
});

test("shortTitle: 브랜드명과 끝의 세일을 떼어 막대에 맞게 줄인다", () => {
  assert.equal(shortTitle("올리브영 올영세일", "올리브영"), "올영");
  assert.equal(shortTitle("겨울 세일", "무신사"), "겨울");
  assert.equal(shortTitle("세일", "무신사"), "세일");
  assert.equal(shortTitle("블랙프라이데이", "나이키"), "블랙프라이데이");
});
