import type { Game } from "../games/types";
import { getWinner, type GameSide } from "../games/winner";

// Match utile au choix d'un compte de démo : son id et de quoi connaître le vainqueur.
export type DemoGame = Pick<Game, "id" | "status" | "homeScore" | "visitorScore">;

// Nombre de 0 à 99 tiré d'un texte. Le même texte donne toujours le même nombre :
// la démo reste identique d'une réinitialisation à l'autre, sans Math.random().
// Hachage FNV-1a puis brassage final (celui de MurmurHash3) : sans ce brassage, deux ids
// de match consécutifs donnent des nombres proches et les pronos forment des séries.
export function getDemoScore(seed: string): number {
  let hash = 2166136261;
  for (const char of seed) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return (hash >>> 0) % 100;
}

// Camp choisi sur un match par un compte de démo (joueur fictif ou compte Demo).
// Match terminé : le bon camp dans `accuracy` % des cas (0 à 100).
// Match sans vainqueur connu : un camp au hasard, mais toujours le même.
export function getDemoPick(playerSeed: string, accuracy: number, game: DemoGame): GameSide {
  const score = getDemoScore(`${playerSeed}:${game.id}`);
  const winner = getWinner(game);
  if (winner === null) {
    return score < 50 ? "home" : "visitor";
  }
  if (score < accuracy) {
    return winner;
  }
  return winner === "home" ? "visitor" : "home";
}
