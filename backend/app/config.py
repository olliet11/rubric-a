from pathlib import Path

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """App configuration; every value overridable via env."""

    data_dir: Path = Path(__file__).resolve().parents[2] / "data"
    db_url: str = ""  # derived from data_dir when empty
    litellm_model: str = ""  # e.g. "anthropic/claude-sonnet-5" or "gpt-4o-mini"; empty disables LLM provider
    yolo_model: str = "yolo11n.pt"
    sam_model: str = "mobile_sam.pt"
    whisper_model: str = "base"
    spacy_model: str = "en_core_web_sm"
    warmup_models: bool = True

    model_config = {"env_prefix": "RUBRIC_", "env_file": ".env", "extra": "ignore"}

    @property
    def media_root(self) -> Path:
        return self.data_dir / "media"

    @property
    def database_url(self) -> str:
        if self.db_url:
            return self.db_url
        return f"sqlite:///{self.data_dir / 'rubric.db'}"


settings = Settings()
settings.data_dir.mkdir(parents=True, exist_ok=True)
settings.media_root.mkdir(parents=True, exist_ok=True)
