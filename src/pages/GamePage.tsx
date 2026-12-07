/**
 * Game Page - Main game view
 * Version: 1.0.0
 */

import type { PlayerData, RoomState, GameResult } from '../types';
import Hand from '../components/Hand';
import PlayerSlot from '../components/PlayerSlot';
import BetSelector from '../components/BetSelector';

interface GamePageProps {
  player: PlayerData;
  room: RoomState;
  results: GameResult[] | null;
  onStartBetting: () => void;
  onPlaceBet: (amount: number) => void;
  onHit: () => void;
  onStand: () => void;
  onDouble: () => void;
  onLeaveRoom: () => void;
}

export default function GamePage({
  player,
  room,
  results,
  onStartBetting,
  onPlaceBet,
  onHit,
  onStand,
  onDouble,
  onLeaveRoom
}: GamePageProps) {
  const isHost = room.hostId === player.id;
  const me = room.players.find(p => p.id === player.id);
  const isMyTurn = room.currentPlayerId === player.id;
  const canDouble = me && me.hand.length === 2 && me.bet * 2 <= me.balance;

  const getPhaseText = () => {
    switch (room.phase) {
      case 'waiting':
        return '等待玩家中...';
      case 'betting':
        return '請下注！';
      case 'dealing':
        return '發牌中...';
      case 'playing':
        return isMyTurn ? '輪到你了！' : `${room.players[room.currentPlayerIndex]?.name} 的回合`;
      case 'dealer':
        return '莊家回合...';
      case 'result':
        return '本局結束！';
      default:
        return '';
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="bg-slate-900/80 backdrop-blur-sm border-b border-slate-700 p-4">
        <div className="max-w-6xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-4">
            <button
              onClick={onLeaveRoom}
              className="text-slate-400 hover:text-white transition-colors"
            >
              &larr; 離開
            </button>
            <div>
              <h1 className="text-white font-bold">房間 {room.id}</h1>
              <p className="text-slate-400 text-sm">第 {room.roundNumber} 局</p>
            </div>
          </div>

          <div className="text-center">
            <p className="text-amber-400 font-bold text-lg">{getPhaseText()}</p>
          </div>

          <div className="bg-slate-800 px-4 py-2 rounded-lg">
            <p className="text-white font-medium">{player.name}</p>
            <p className="text-amber-400 text-sm font-bold">
              ${(me?.balance ?? player.balance).toLocaleString()}
            </p>
          </div>
        </div>
      </header>

      {/* Main game area */}
      <main className="flex-1 p-4 max-w-6xl mx-auto w-full">
        {/* Dealer section */}
        <div className="bg-gradient-to-b from-green-900/40 to-green-800/30 rounded-xl p-6 mb-6 border border-green-700/30">
          <div className="text-center">
            <p className="text-slate-300 text-sm mb-2">莊家</p>
            {room.dealer?.hand?.length > 0 ? (
              <Hand
                cards={room.dealer.hand}
                value={room.dealer.hidden ? undefined : room.dealer.handValue}
                isDealer
                size="lg"
              />
            ) : (
              <div className="h-28 flex items-center justify-center text-slate-500">
                等待發牌...
              </div>
            )}
          </div>
        </div>

        {/* Players section */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 mb-6">
          {room.players.map(p => {
            const playerResult = results?.find(r => r.playerId === p.id);
            return (
              <PlayerSlot
                key={p.id}
                player={{ ...p, isMe: p.id === player.id }}
                isCurrentPlayer={room.currentPlayerId === p.id}
                result={playerResult}
              />
            );
          })}

          {/* Empty slots */}
          {Array.from({ length: room.settings.maxPlayers - room.players.length }).map((_, i) => (
            <div
              key={`empty-${i}`}
              className="bg-slate-800/30 rounded-xl p-4 border border-dashed border-slate-700 flex items-center justify-center min-h-[200px]"
            >
              <span className="text-slate-600">空位</span>
            </div>
          ))}
        </div>

        {/* Action section */}
        <div className="bg-slate-800/50 rounded-xl p-6 border border-slate-700">
          {/* Waiting phase - Host can start */}
          {room.phase === 'waiting' && isHost && room.players.length >= 1 && (
            <div className="text-center">
              <button
                onClick={onStartBetting}
                className="px-8 py-4 bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 text-white font-bold text-xl rounded-xl transition-all shadow-lg shadow-green-500/25"
              >
                開始遊戲
              </button>
            </div>
          )}

          {/* Waiting phase - Not host */}
          {room.phase === 'waiting' && !isHost && (
            <div className="text-center">
              <p className="text-slate-400">等待房主開始遊戲...</p>
            </div>
          )}

          {/* Betting phase */}
          {room.phase === 'betting' && me && !me.isReady && (
            <BetSelector
              minBet={room.settings.minBet}
              maxBet={room.settings.maxBet}
              balance={me.balance}
              onPlaceBet={onPlaceBet}
            />
          )}

          {/* Betting phase - Already bet */}
          {room.phase === 'betting' && me?.isReady && (
            <div className="text-center">
              <p className="text-green-400 font-bold text-xl mb-2">
                已下注: ${me.bet}
              </p>
              <p className="text-slate-400">等待其他玩家...</p>
            </div>
          )}

          {/* Playing phase - My turn */}
          {room.phase === 'playing' && isMyTurn && me?.status === 'playing' && (
            <div className="flex flex-wrap justify-center gap-4">
              <button
                onClick={onHit}
                className="px-8 py-4 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white font-bold text-xl rounded-xl transition-all shadow-lg shadow-blue-500/25"
              >
                要牌
              </button>
              <button
                onClick={onStand}
                className="px-8 py-4 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-900 font-bold text-xl rounded-xl transition-all shadow-lg shadow-amber-500/25"
              >
                停牌
              </button>
              {canDouble && (
                <button
                  onClick={onDouble}
                  className="px-8 py-4 bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700 text-white font-bold text-xl rounded-xl transition-all shadow-lg shadow-purple-500/25"
                >
                  加倍
                </button>
              )}
            </div>
          )}

          {/* Playing phase - Not my turn */}
          {room.phase === 'playing' && !isMyTurn && (
            <div className="text-center">
              <p className="text-slate-400">
                等待 {room.players[room.currentPlayerIndex]?.name} 行動中...
              </p>
            </div>
          )}

          {/* Dealer phase */}
          {room.phase === 'dealer' && (
            <div className="text-center">
              <p className="text-slate-400 text-lg">莊家翻牌中...</p>
            </div>
          )}

          {/* Result phase */}
          {room.phase === 'result' && (
            <div className="text-center">
              <h3 className="text-2xl font-bold text-white mb-4">本局結束！</h3>

              {results && (
                <div className="space-y-2 mb-6">
                  {results.map(result => {
                    const outcomeText = {
                      win: '贏了',
                      lose: '輸了',
                      push: '平手',
                      blackjack: '21點！',
                      bust: '爆牌'
                    }[result.outcome] || result.outcome;
                    return (
                      <div
                        key={result.playerId}
                        className={`inline-block px-4 py-2 rounded-lg ${
                          result.outcome === 'win' || result.outcome === 'blackjack'
                            ? 'bg-green-500/20 text-green-400'
                            : result.outcome === 'lose' || result.outcome === 'bust'
                            ? 'bg-red-500/20 text-red-400'
                            : 'bg-slate-500/20 text-slate-400'
                        }`}
                      >
                        {result.playerName}: {outcomeText}
                        {result.payout !== 0 && ` (${result.payout > 0 ? '+' : '-'}$${Math.abs(result.payout)})`}
                      </div>
                    );
                  })}
                </div>
              )}

              {isHost && results && (
                <button
                  onClick={onStartBetting}
                  className="px-8 py-4 bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 text-white font-bold text-xl rounded-xl transition-all shadow-lg shadow-green-500/25"
                >
                  下一局
                </button>
              )}

              {!isHost && (
                <p className="text-slate-400">等待房主開始下一局...</p>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Room info footer */}
      <footer className="bg-slate-900/80 border-t border-slate-700 p-2">
        <div className="max-w-6xl mx-auto flex justify-center gap-6 text-xs text-slate-500">
          <span>下注: ${room.settings.minBet} - ${room.settings.maxBet}</span>
          <span>玩家: {room.players.length}/{room.settings.maxPlayers}</span>
          <span>牌組: {room.settings.numDecks}</span>
        </div>
      </footer>
    </div>
  );
}
