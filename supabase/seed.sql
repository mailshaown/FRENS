-- Synthetic Development Seed Note:
-- Real customer data is strictly prohibited.
-- Synthetic seed accounts (@maya.chen, @liam.k, @admin.ops) are provisioned via Auth API / test harness.
INSERT INTO public.application_settings (key, value_json)
VALUES
  ('min_eligible_age', '18'::jsonb),
  ('maintenance_mode', 'false'::jsonb)
ON CONFLICT (key) DO NOTHING;
