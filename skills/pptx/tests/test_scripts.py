import subprocess
import sys
from pathlib import Path


SKILL_ROOT = Path(__file__).parent.parent
PYTHON = str(SKILL_ROOT / ".venv" / "bin" / "python")
SCRIPTS_DIR = str(SKILL_ROOT / "scripts")


def test_thumbnail_script_exists():
    """Test that thumbnail.py can be imported from scripts directory."""
    result = subprocess.run(
        [PYTHON, "-c", "import sys; sys.path.insert(0, '.'); import thumbnail"],
        capture_output=True,
        text=True,
        cwd=SCRIPTS_DIR
    )
    assert result.returncode == 0, f"thumbnail.py import failed: {result.stderr}"


def test_clean_script_exists():
    """Test that clean.py can be imported from scripts directory."""
    result = subprocess.run(
        [PYTHON, "-c", "import sys; sys.path.insert(0, '.'); import clean"],
        capture_output=True,
        text=True,
        cwd=SCRIPTS_DIR
    )
    assert result.returncode == 0, f"clean.py import failed: {result.stderr}"


def test_markitdown_available():
    """Test that markitdown is installed and available."""
    result = subprocess.run(
        [PYTHON, "-c", "import markitdown; print(markitdown.__version__)"],
        capture_output=True,
        text=True
    )
    assert result.returncode == 0, f"markitdown import failed: {result.stderr}"


def test_pillow_available():
    """Test that Pillow is installed."""
    result = subprocess.run(
        [PYTHON, "-c", "from PIL import Image; print(Image.__version__)"],
        capture_output=True,
        text=True
    )
    assert result.returncode == 0, f"Pillow import failed: {result.stderr}"
