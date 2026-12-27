# -*- coding: utf-8 -*-
"""
小工具：將新版「高中英文參考詞彙表_全六級與附錄_終極總資料庫.csv」
轉換成系統專用資料檔 data/vocab-level1-6.js
使用方式：把新 CSV 放在同層資料夾並執行：python tools/csv_to_js_updater.py 新檔名.csv
"""
import sys, os, csv, json

if len(sys.argv) < 2:
    print("用法：python tools/csv_to_js_updater.py <您的新版CSV檔路徑>")
    sys.exit(1)

csv_path = sys.argv[1]
out_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "vocab-level1-6.js")

rows = []
with open(csv_path, "r", encoding="utf-8-sig", newline="") as f:
    reader = csv.DictReader(f)
    for r in reader:
        word = (r.get("單字") or "").strip()
        if not word:
            continue
        try:
            sense_no = int(float(r.get("義項序") or 1))
        except Exception:
            sense_no = 1
        rows.append([
            (r.get("詞條ID") or "").strip(),
            (r.get("級數") or "").strip(),
            (r.get("原大考詞條") or "").strip(),
            word,
            sense_no,
            (r.get("詞性") or "").strip(),
            (r.get("中文解釋") or "").strip(),
            (r.get("英文例句") or "").strip(),
            (r.get("例句中譯") or "").strip(),
            (r.get("單字重點用法補充") or "").strip(),
            (r.get("易混淆字_干擾詞庫") or "").strip(),
            (r.get("歷屆大考出現紀錄") or "").strip()
        ])

with open(out_path, "w", encoding="utf-8") as out:
    out.write("// 由 csv_to_js_updater.py 自動更新\n")
    out.write("window.BUILTIN_VOCAB_LEVELS = " + json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + ";\n")

print(f"更新完成！共寫入 {len(rows)} 筆資料至 {out_path}")
