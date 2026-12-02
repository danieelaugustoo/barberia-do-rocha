-- known_devices guarda dado pessoal de dispositivo dos funcionários: o papel de análise/suporte
-- não lê (como session, account e os demais da migration 0003).
REVOKE SELECT ON "known_devices" FROM app_readonly;
