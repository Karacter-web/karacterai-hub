-- Remove the OTP rate-limit table used exclusively by the retired standalone Neon Auth API.
-- The table was verified empty before applying this migration.
DROP TABLE IF EXISTS devs.otp_rate_limits;
