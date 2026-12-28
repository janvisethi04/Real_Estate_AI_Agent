from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    DATABASE_URL: str = "postgresql+asyncpg://converse:converse_secret_2026@postgres:5432/converse_re"
    REDIS_URL: str = "redis://redis:6379/0"

    PUBLIC_BASE_URL: str = "https://api-realestateaiagent.theconverseai.com"
    BUYER_PORTAL_BASE_URL: str = "https://realestateaiagent.theconverseai.com"

    TWILIO_ACCOUNT_SID: str = ""
    TWILIO_AUTH_TOKEN: str = ""
    TWILIO_VOICE_NUMBER: str = ""
    TWILIO_WHATSAPP_NUMBER: str = "whatsapp:+14155238886"
    TWILIO_VALIDATE_SIGNATURE: bool = False

    GEMINI_API_KEY: str = ""
    GEMINI_LIVE_MODEL: str = "models/gemini-2.5-flash-native-audio-preview-12-2025"
    GEMINI_VOICE_NAME: str = "Charon"
    GEMINI_CHAT_MODEL: str = "gemini-3.5-flash-lite"

    OPENAI_API_KEY: str = ""
    OPENAI_REALTIME_MODEL: str = "gpt-4o-realtime-preview"
    OPENAI_CHAT_MODEL: str = "gpt-4o-mini"

    META_VERIFY_TOKEN: str = "converse_meta_verify_2026"
    META_PAGE_ACCESS_TOKEN: str = ""
    META_WHATSAPP_TOKEN: str = ""
    META_PHONE_NUMBER_ID: str = ""

    DASHBOARD_USERNAME: str = "broker"
    DASHBOARD_PASSWORD: str = "converse2026"
    DASHBOARD_AUTH_SECRET: str = "converse_jwt_secret_2026_change_me"

    BROKER_WORK_START_HOUR: int = 10
    BROKER_WORK_END_HOUR: int = 19
    DEFAULT_MEET_LINK: str = "https://meet.google.com/new"


settings = Settings()
