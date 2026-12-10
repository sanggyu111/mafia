import { useState } from "react";
import type { Invite } from "../screens/types";

// 이 주소를 열면 첫 화면이 입장하기로 열리고 입장 코드가 채워진다
function inviteLink(roomCode: string): string {
  const url = new URL(window.location.href);
  url.search = `?room=${roomCode}`;
  url.hash = "";
  return url.toString();
}

// 대기실에서 친구를 부를 때 쓰는 카드. 말로 불러 줄 수 있게 코드와 비밀번호를 크게 보여 준다.
function InviteCard({ roomCode, password }: Invite) {
  const [note, setNote] = useState<string | null>(null);

  const share = async () => {
    const url = inviteLink(roomCode);
    const text = `마피아 하자! 입장 코드 ${roomCode} · 비밀번호 ${password}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "마피아", text, url });
        return;
      } catch (error) {
        // 공유 창을 닫은 것이면 아무것도 하지 않는다
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setNote("복사했어요. 단톡방에 붙여 넣어 주세요.");
    } catch {
      setNote("복사하지 못했어요. 코드와 비밀번호를 말로 알려 주세요.");
    }
  };

  return (
    <section className="card invite">
      <dl className="invite-codes">
        <div>
          <dt>입장 코드</dt>
          <dd>{roomCode}</dd>
        </div>
        <div>
          <dt>비밀번호</dt>
          <dd>{password}</dd>
        </div>
      </dl>
      <button type="button" className="btn ghost small" onClick={share}>
        초대 링크 보내기
      </button>
      {note && (
        <p className="invite-note" role="status">
          {note}
        </p>
      )}
    </section>
  );
}

export default InviteCard;
