import { useState } from "react";
import GameGuide from "../components/GameGuide";
import InviteCard from "../components/InviteCard";
import PlayerList from "../components/PlayerList";
import Screen from "../components/Screen";
import Stepper from "../components/Stepper";
import Toggle from "../components/Toggle";
import { usePending } from "../hooks/usePending";
import { MAX_PLAYERS, MIN_PLAYERS, maxMafiaCount } from "@mafia/shared/rules";
import type { GameScreenProps } from "./types";

// 방장이 시작 버튼에 보여 줄 글. 시작할 수 없으면 그 이유를 쓴다.
function startLabel(playerCount: number, waitingCount: number): string {
  if (playerCount < MIN_PLAYERS) return `${MIN_PLAYERS}명 이상 모여야 해요`;
  if (waitingCount > 0) return `${waitingCount}명이 아직 준비 중이에요`;
  return "게임 시작";
}

function LobbyScreen({ view, api, invite }: GameScreenProps) {
  const { me, players, roleCounts, settings } = view;
  const guests = players.filter((player) => !player.isHost);
  const readyCount = guests.filter((player) => player.ready).length;
  const waitingCount = guests.length - readyCount;
  const canStart = players.length >= MIN_PLAYERS && waitingCount === 0;
  const locked = !me.isHost;
  const [guideOpen, setGuideOpen] = useState(false);
  // 준비완료·취소를 누르자마자 바뀐 모습을 보여 준다
  const [sending, run] = usePending<boolean>();
  const ready = sending?.value ?? me.ready;
  const setReady = (next: boolean) => run(next, () => api.setReady(next));

  return (
    <>
      <Screen
        eyebrow={`입장 코드 ${view.roomCode}`}
        title="친구들을 기다리는 중"
        subtitle={`${players.length}명 참가 · ${readyCount}/${guests.length}명 준비 · ${MIN_PLAYERS}~${MAX_PLAYERS}명`}
        headAction={
          <div className="head-actions">
            <button type="button" className="chip-btn" onClick={() => setGuideOpen(true)}>
              설명
            </button>
            <button type="button" className="chip-btn" onClick={() => api.leaveRoom()}>
              나가기
            </button>
          </div>
        }
        actions={
          me.isHost ? (
            <button type="button" className="btn" disabled={!canStart} onClick={() => api.startGame()}>
              {startLabel(players.length, waitingCount)}
            </button>
          ) : ready ? (
            <>
              <p className="hint">준비 완료! 방장이 시작하기를 기다리는 중…</p>
              <button type="button" className="btn ghost" onClick={() => setReady(false)}>
                준비 취소
              </button>
            </>
          ) : (
            <button type="button" className="btn" onClick={() => setReady(true)}>
              준비완료
            </button>
          )
        }
      >
        {/* 넓은 화면에서는 왼쪽에 초대·참가자, 오른쪽에 직업 구성·설정을 둔다 */}
        <div className="lobby-layout">
          <div className="lobby-column">
            <InviteCard roomCode={invite.roomCode} password={invite.password} />

            <div className="lobby-players">
              <PlayerList
                players={players}
                trailing={(player) => (
                  <>
                    {!player.isHost && (
                      <span className="ready-chip" data-ready={player.ready}>
                        {player.ready ? "준비" : "대기"}
                      </span>
                    )}
                    {me.isHost && !player.isHost && (
                      <button
                        type="button"
                        className="chip-btn"
                        onClick={() => api.kickPlayer(player.id)}
                      >
                        내보내기
                      </button>
                    )}
                  </>
                )}
              />
            </div>
          </div>
          <div className="lobby-column">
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
                description="누르기 전에 생각하는 시간 (두 번). 선택은 모두 누를 때까지 기다려요"
                value={settings.nightThinkSeconds}
                min={3}
                max={10}
                unit="초"
                disabled={locked}
                onChange={(value) => api.updateSettings({ nightThinkSeconds: value })}
              />
              <Toggle
                label="첫날 낮부터 시작"
                description="켜면 직업 확인 뒤 토론부터 해요. 끄면 밤부터 시작해요"
                checked={settings.startWithDay}
                disabled={locked}
                onChange={(checked) => api.updateSettings({ startWithDay: checked })}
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
                label="투표 기권 허용"
                description="낮 투표에서 아무도 고르지 않고 기권할 수 있어요"
                checked={settings.allowAbstain}
                disabled={locked}
                onChange={(checked) => api.updateSettings({ allowAbstain: checked })}
              />
              <Toggle
                label="투표 내역 공개"
                description="누가 누구에게 투표했는지 보여 줘요"
                checked={settings.openVote}
                disabled={locked}
                onChange={(checked) => api.updateSettings({ openVote: checked })}
              />
            </section>
          </div>
        </div>
      </Screen>
      {guideOpen && <GameGuide onClose={() => setGuideOpen(false)} />}
    </>
  );
}

export default LobbyScreen;
