import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "개인정보처리방침",
  description: "세일캘린더가 어떤 정보를 저장하고, 어떤 정보는 저장하지 않는지 정리했어요.",
};

const sections: { title: string; body: string[] }[] = [
  {
    title: "로그인할 때",
    body: [
      "Google 또는 카카오 계정으로 로그인하면, 로그인 제공자가 알려 주는 계정 식별자·이름·프로필 사진 주소를 받아 화면에 표시해요. 비밀번호는 이 사이트가 받지 않아요.",
      "로그인하지 않아도 세일 일정은 그대로 볼 수 있어요.",
    ],
  },
  {
    title: "관심 브랜드와 알림",
    body: [
      "고른 관심 브랜드와 알림 받을 날짜(며칠 전에 알려 줄지)를 계정에 저장해요. 캘린더 구독 주소를 만들면 그 주소에 들어가는 무작위 토큰도 함께 저장해요.",
      "푸시 알림을 켜면 브라우저가 만든 구독 주소와 암호화 키를 저장해요. 알림을 끄면 그 정보는 지워져요.",
    ],
  },
  {
    title: "세일 제보와 신고",
    body: [
      "세일을 제보하면 브랜드·행사 이름·기간·근거 링크와 제보한 계정 식별자를 저장해요. 제보한 사람은 다른 이용자에게 보이지 않아요.",
      "일정이 틀렸다고 신고하면 어떤 일정을 신고했는지와 계정 식별자만 저장해요. 브랜드 추가 요청에 투표한 기록도 같은 방식으로 저장해요.",
    ],
  },
  {
    title: "방문 통계와 브라우저 저장",
    body: [
      "어떤 페이지가 얼마나 열리는지 Vercel Web Analytics로 페이지뷰만 세요. 누가 봤는지는 세지 않아요.",
      "밝은 화면·어두운 화면 선택은 브라우저 안에만 저장하고 서버로 보내지 않아요.",
    ],
  },
  {
    title: "저장하지 않는 것",
    body: [
      "결제 정보는 받지 않아요. 이 사이트에서는 물건을 팔지 않아요.",
      "위치 정보, 연락처, 다른 사이트에서 본 상품 기록은 수집하지 않아요.",
      "광고용으로 정보를 팔거나 넘기지 않아요.",
    ],
  },
  {
    title: "어디에 저장하나요",
    body: [
      "계정·구독·제보 정보는 Google Firebase(인증과 Firestore 데이터베이스)에 저장해요. 사이트 자체는 Vercel에서 운영해요.",
    ],
  },
  {
    title: "지우고 싶을 때",
    body: [
      "관심 브랜드와 알림 설정은 사이트 안에서 바로 바꿀 수 있고, 푸시 알림은 끄면 구독 정보가 지워져요.",
      "계정과 제보 기록까지 지우고 싶으면 아래 문의로 알려 주세요. 확인한 뒤 지워 드릴게요.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <Link href="/" className="text-sm text-muted underline underline-offset-2 hover:text-foreground">
        ← 세일캘린더로 돌아가기
      </Link>
      <h1 className="mt-4 text-2xl font-bold">개인정보처리방침</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        세일캘린더가 어떤 정보를 저장하는지, 실제로 저장하는 것만 적었어요. 없는 건 없다고 적었어요.
      </p>

      {sections.map((s) => (
        <section key={s.title} className="mt-7">
          <h2 className="text-base font-bold">{s.title}</h2>
          {s.body.map((line) => (
            <p key={line} className="mt-1.5 text-sm leading-relaxed text-muted">
              {line}
            </p>
          ))}
        </section>
      ))}

      <section className="mt-7">
        <h2 className="text-base font-bold">문의</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          {/* TODO: 실제 문의 메일 주소가 정해지면 여기에 mailto 링크로 바꾼다 */}
          문의 창구는 준비 중이에요. 개인정보 삭제 요청도 이곳으로 받을 예정이에요.
        </p>
      </section>

      <p className="mt-10 text-xs text-muted">이 방침이 바뀌면 이 페이지에 바뀐 내용을 올려요.</p>
    </main>
  );
}
