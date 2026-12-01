-- CreateEnum
CREATE TYPE "GameSide" AS ENUM ('home', 'visitor');

-- CreateTable
CREATE TABLE "prediction" (
    "userId" TEXT NOT NULL,
    "gameId" INTEGER NOT NULL,
    "pick" "GameSide" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3),

    CONSTRAINT "prediction_pkey" PRIMARY KEY ("userId","gameId")
);

-- CreateIndex
CREATE INDEX "prediction_gameId_idx" ON "prediction"("gameId");

-- AddForeignKey
ALTER TABLE "prediction" ADD CONSTRAINT "prediction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prediction" ADD CONSTRAINT "prediction_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
