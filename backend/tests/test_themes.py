from app.themes import THEME_IDS


def test_theme_catalogue():
    # Lista e generată din frontend/src/themes.ts cu: node scripts/sync-themes.mjs
    assert len(THEME_IDS) == 356
    for theme_id in ("padure", "cer", "apus", "dark-violet", "craciun", "oua-incondeiate", "artificii", "l-violet-1", "d-gri-10"):
        assert theme_id in THEME_IDS
    assert all(len(theme_id) <= 20 for theme_id in THEME_IDS)
