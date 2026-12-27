-- Align Patient.rutHash with schema.prisma (field added after the init migration)
ALTER TABLE "Patient" ADD COLUMN IF NOT EXISTS "rutHash" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "Patient_rutHash_key" ON "Patient"("rutHash");

-- Prevent two active appointments from occupying the same start time,
-- including concurrent booking requests.
CREATE UNIQUE INDEX IF NOT EXISTS "Appointment_active_slot_key"
ON "Appointment"("date")
WHERE "status" IN ('BOOKED', 'RESCHEDULED');
