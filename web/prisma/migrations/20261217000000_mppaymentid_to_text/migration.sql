-- mpPaymentId: Int -> String (Mercado Pago payment ids excedem INT4)
ALTER TABLE "Job" ALTER COLUMN "mpPaymentId" TYPE TEXT USING "mpPaymentId"::text;
