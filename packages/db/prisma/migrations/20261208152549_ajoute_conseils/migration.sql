-- CreateEnum
CREATE TYPE "AdviceConfidence" AS ENUM ('low', 'medium', 'high');

-- CreateTable
CREATE TABLE "game_advice" (
    "gameId" INTEGER NOT NULL,
    "winner" "GameSide" NOT NULL,
    "confidence" "AdviceConfidence" NOT NULL,
    "explanation" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "game_advice_pkey" PRIMARY KEY ("gameId")
);

-- AddForeignKey
ALTER TABLE "game_advice" ADD CONSTRAINT "game_advice_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
