-- CreateTable
CREATE TABLE "auth_attempt" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "windowStart" BIGINT NOT NULL,

    CONSTRAINT "auth_attempt_pkey" PRIMARY KEY ("key")
);
