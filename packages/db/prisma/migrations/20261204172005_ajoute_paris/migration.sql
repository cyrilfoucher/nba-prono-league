-- CreateTable
CREATE TABLE "bet" (
    "id" TEXT NOT NULL,
    "leagueId" TEXT NOT NULL,
    "stake" TEXT NOT NULL,
    "startDay" TEXT NOT NULL,
    "endDay" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bet_participant" (
    "betId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "joinedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bet_participant_pkey" PRIMARY KEY ("betId","userId")
);

-- CreateIndex
CREATE INDEX "bet_leagueId_idx" ON "bet"("leagueId");

-- CreateIndex
CREATE INDEX "bet_participant_userId_idx" ON "bet_participant"("userId");

-- AddForeignKey
ALTER TABLE "bet" ADD CONSTRAINT "bet_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "league"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bet_participant" ADD CONSTRAINT "bet_participant_betId_fkey" FOREIGN KEY ("betId") REFERENCES "bet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bet_participant" ADD CONSTRAINT "bet_participant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
