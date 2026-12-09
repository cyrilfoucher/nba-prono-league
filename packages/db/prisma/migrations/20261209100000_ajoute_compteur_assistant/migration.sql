-- CreateTable
CREATE TABLE "assistant_question_count" (
    "userId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "count" INTEGER NOT NULL,

    CONSTRAINT "assistant_question_count_pkey" PRIMARY KEY ("userId","day")
);

-- AddForeignKey
ALTER TABLE "assistant_question_count" ADD CONSTRAINT "assistant_question_count_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
