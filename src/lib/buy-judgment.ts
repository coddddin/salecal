import { diffDays, rangeLabel } from "./dates";
import { displayTitle } from "./display";

export interface BuyJudgment {
  verdict: string;
  reason: string;
}

/** 할인 문구에서 가장 큰 % 숫자. 예: "최대 46%" → 46, 없으면 null */
export function maxDiscountPercent(discount: string | undefined): number | null {
  if (!discount) return null;
  const nums = [...discount.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => Number(m[1]));
  return nums.length ? Math.max(...nums) : null;
}

/**
 * "지금 사도 될까" 한 줄 판단. 근거를 계산할 수 있을 때만 돌려준다.
 * - 진행 중 세일: 할인율이 지난 세일 최대 할인율과 견줄 수 있을 때만 판단
 * - 세일 전: 다음 세일(확정 또는 예상)까지 남은 날수로 판단. 예상이면 문구에 예상임을 밝힌다
 * 기록이 얇은 브랜드(과거 기록 3건 미만)는 확정 일정이 임박했을 때만 판단한다.
 */
export function buyJudgment(input: {
  today: string;
  next: { title: string; start: string; end: string; expected: boolean; discount?: string } | null;
  pastDiscounts: (string | undefined)[];
  historyCount: number;
}): BuyJudgment | null {
  const { today, next, historyCount } = input;
  if (!next) return null;
  const title = displayTitle(next.title);
  const live = next.start <= today && next.end >= today;

  if (live) {
    const now = maxDiscountPercent(next.discount);
    const pastMax = Math.max(0, ...input.pastDiscounts.map((d) => maxDiscountPercent(d) ?? 0));
    if (now === null || pastMax === 0) return null;
    if (now >= pastMax * 0.9) {
      return { verdict: "지금 사도 괜찮아요", reason: `진행 중인 ${title} 할인율이 최대 ${now}%로, 지난 세일에서 본 가장 큰 할인율(${pastMax}%)과 비슷한 수준이에요.` };
    }
    if (now < pastMax * 0.7) {
      return { verdict: "급하지 않으면 다음 세일을 기다려 보세요", reason: `지금은 최대 ${now}%인데, 지난 세일에서는 최대 ${pastMax}%까지 할인한 적이 있어요.` };
    }
    return { verdict: "필요한 물건이면 지금 사도 돼요", reason: `지금 최대 ${now}% 할인 중이에요. 지난 세일 최대 할인율은 ${pastMax}%였어요.` };
  }

  const until = diffDays(today, next.start);
  if (until < 0) return null;
  // 예상 일정은 기록이 어느 정도 쌓였을 때만 판단 근거로 쓴다
  if (next.expected && historyCount < 3) return null;
  const when = next.expected ? `${rangeLabel(next.start, next.end, today)}쯤으로 예상되는 ${title}` : `${rangeLabel(next.start, next.end, today)} ${title}`;
  if (until <= 14) return { verdict: "조금만 기다리세요", reason: `${when}까지 ${until}일 남았어요.` };
  if (until <= 45) return { verdict: "기다릴 만해요", reason: `${when}까지 ${until}일 남았어요. 급하지 않으면 그때 사는 게 나아요.` };
  // 46일 넘게 남으면 기다리는 쪽이 손해일 수 있어, 구간을 비우지 않고 같은 기준으로 판단한다
  return { verdict: "급하면 지금 사도 돼요", reason: `다음 세일인 ${when}까지 ${until}일 남았어요. 두 달 가까이 기다릴 게 아니라면 지금 사도 괜찮아요.` };
}
