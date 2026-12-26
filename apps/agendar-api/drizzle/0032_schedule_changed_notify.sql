-- Avisa a API (canal "schedule_changed") quando os horários livres mudam. O
-- aviso leva só o id do profissional ou do estabelecimento e sai no commit.
-- No banco, e não em cada rota: vale para qualquer caminho que mude a agenda.
CREATE OR REPLACE FUNCTION notify_employee_schedule_changed() RETURNS trigger AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM pg_notify('schedule_changed', OLD.employee_id::text);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    PERFORM pg_notify('schedule_changed', NEW.employee_id::text);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION notify_establishment_hours_changed() RETURNS trigger AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM pg_notify('schedule_changed', OLD.establishment_id::text);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    PERFORM pg_notify('schedule_changed', NEW.establishment_id::text);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER appointments_schedule_changed
AFTER INSERT OR DELETE OR UPDATE OF employee_id, start_time, end_time, status ON appointments
FOR EACH ROW EXECUTE FUNCTION notify_employee_schedule_changed();
--> statement-breakpoint
CREATE TRIGGER employee_time_blocks_schedule_changed
AFTER INSERT OR DELETE OR UPDATE ON employee_time_blocks
FOR EACH ROW EXECUTE FUNCTION notify_employee_schedule_changed();
--> statement-breakpoint
CREATE TRIGGER employee_recurring_blocks_schedule_changed
AFTER INSERT OR DELETE OR UPDATE ON employee_recurring_blocks
FOR EACH ROW EXECUTE FUNCTION notify_employee_schedule_changed();
--> statement-breakpoint
CREATE TRIGGER establishment_availability_schedule_changed
AFTER INSERT OR DELETE OR UPDATE ON establishment_availability
FOR EACH ROW EXECUTE FUNCTION notify_establishment_hours_changed();
