-- Constraints que o Drizzle não expressa (03, 3.4). Migration manual, revisada linha a linha.
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint

-- Nunca dois atendimentos sobrepostos no mesmo barbeiro. Intervalo [): terminar às 10:40 não
-- conflita com começar às 10:40. Cancelado não ocupa horário.
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_no_overlap"
  EXCLUDE USING gist (
    "barber_id" WITH =,
    tstzrange("starts_at", "ends_at", '[)') WITH &&
  ) WHERE ("status" <> 'CANCELLED');--> statement-breakpoint

-- Períodos abertos do mesmo barbeiro no mesmo dia não podem se sobrepor.
ALTER TABLE "schedule_blocks" ADD CONSTRAINT "schedule_blocks_no_overlap"
  EXCLUDE USING gist (
    "barber_id" WITH =,
    tsrange(("date" + "start_time"), ("date" + "end_time"), '[)') WITH &&
  );
