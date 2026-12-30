import sys
import runpy
from pathlib import Path

# Preload native media and numeric libraries before CUDA initialization.
# The portable Windows runtime can otherwise fail to initialize their DLLs.
import av
import scipy.stats

root = Path(__file__).resolve().parent.parent
comfy = root / "local-ai" / "tools" / "ComfyUI_windows_portable" / "ComfyUI"
main = comfy / "main.py"
sys.path.insert(0, str(comfy))
sys.argv[0] = str(main)
category_config = root / "local-ai" / "config" / "studio-extra-model-paths.yaml"
if category_config.is_file():
    sys.argv.extend(["--extra-model-paths-config", str(category_config)])
runpy.run_path(str(main), run_name="__main__")
