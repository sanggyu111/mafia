import PlayerList from "../components/PlayerList";
import Screen from "../components/Screen";
import Stepper from "../components/Stepper";
import Toggle from "../components/Toggle";
import { MAX_PLAYERS, MIN_PLAYERS, maxMafiaCount } from "@mafia/shared/rules";
import type { GameScreenProps } from "./types";

function LobbyScreen({ view, api }: GameScreenProps) {
  const { me, players, roleCounts, settings } = view;
  const canStart = players.length >= MIN_PLAYERS;
  const locked = !me.isHost;

  return (
    <Screen
      eyebrow={`방 코드 ${view.roomCode}`}
      title="친구들을 기다리는 중"
      subtitle={`${players.length}명 참가 · ${MIN_PLAYERS}~${MAX_PLAYERS}명이 할 수 있어요`}
      actions={
        me.isHost ? (
          <button type="button" className="btn" disabled={!canStart} onClick={() => api.startGame()}>
            {canStart ? "게임 시작" : `${MIN_PLAYERS}명 이상 모여야 해요`}
          </button>
        ) : (
          <p className="hint">방장이 시작하기를 기다리는 중…</p>
        )
      }
    >
      <PlayerList
        players={players}
        trailing={(player) =>
          me.isHost &&
          !player.isHost && (
            <button type="button" className="chip-btn" onClick={() => api.kickPlayer(player.id)}>
              내보내기
            </button>
          )
        }
      />

      <section className="card">
        <h2>직업 구성</h2>
        <p className="role-counts">
          마피아 {roleCounts.mafia} · 의사 {roleCounts.doctor} · 경찰 {roleCounts.police} · 시민{" "}
          {roleCounts.citizen}
        </p>
      </section>

      <section className="card">
        <h2>게임 설정{locked && <span className="tag"> · 방장만 바꿀 수 있어요</span>}</h2>
        <Stepper
          label="마피아 수"
          description={settings.mafiaCount === null ? "인원에 맞춰 자동" : "직접 정함"}
          value={roleCounts.mafia}
          min={1}
          max={maxMafiaCount(players.length)}
          unit="명"
          disabled={locked}
          onChange={(value) => api.updateSettings({ mafiaCount: value })}
        />
        <Stepper
          label="토론 시간"
          value={settings.discussionSeconds / 60}
          min={1}
          max={10}
          unit="분"
          disabled={locked}
          onChange={(value) => api.updateSettings({ discussionSeconds: value * 60 })}
        />
        <Stepper
          label="밤 생각 시간"
          description="누르기 전에 생각하는 시간 (두 번)"
          value={settings.nightThinkSeconds}
          min={3}
          max={10}
          unit="초"
          disabled={locked}
          onChange={(value) => api.updateSettings({ nightThinkSeconds: value })}
        />
        <Stepper
          label="밤 선택 시간"
          description="한 명을 누르는 시간 (두 번)"
          value={settings.nightPickSeconds}
          min={3}
          max={10}
          unit="초"
          disabled={locked}
          onChange={(value) => api.updateSettings({ nightPickSeconds: value })}
        />
        <Toggle
          label="죽은 사람 직업 공개"
          description="죽으면 그 사람의 직업을 모두에게 알려요"
          checked={settings.revealRoleOnDeath}
          disabled={locked}
          onChange={(checked) => api.updateSettings({ revealRoleOnDeath: checked })}
        />
        <Toggle
          label="최후 변론 뒤 찬반 투표"
          description="끄면 변론이 끝난 뒤 바로 처형해요"
          checked={settings.judgmentVote}
          disabled={locked}
          onChange={(checked) => api.updateSettings({ judgmentVote: checked })}
        />
        <Toggle
          label="의사가 자기 자신을 지킬 수 있음"
          checked={settings.doctorSelfHeal}
          disabled={locked}
          onChange={(checked) => api.updateSettings({ doctorSelfHeal: checked })}
        />
        <Toggle
          label="투표 내역 공개"
          description="누가 누구에게 투표했는지 보여 줘요"
          checked={settings.openVote}
          disabled={locked}
          onChange={(checked) => api.updateSettings({ openVote: checked })}
        />
      </section>
    </Screen>
  );
}

export default LobbyScreen;
