# -*- coding: utf-8 -*-
"""
小工具：將新版「歷屆單字題目與答案 CSV」與「歷屆單字題選項資料庫 CSV」
轉換成系統專用資料檔 data/exam-vocab.js
使用方式：
  python tools/exam_csv_to_js_updater.py <題目庫.csv> <選項庫.csv>
"""
import sys, os, json

if len(sys.argv) < 3:
    print("用法：python tools/exam_csv_to_js_updater.py <新版題目庫.csv> <新版選項庫.csv>")
    sys.exit(1)

q_csv_path = sys.argv[1]
v_csv_path = sys.argv[2]
out_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "exam-vocab.js")

with open(q_csv_path, "r", encoding="utf-8-sig") as fq:
    q_text = fq.read()
with open(v_csv_path, "r", encoding="utf-8-sig") as fv:
    v_text = fv.read()

with open(out_path, "w", encoding="utf-8") as out:
    out.write("// 由 exam_csv_to_js_updater.py 自動編譯更新\n")
    out.write("window.BUILTIN_EXAM_QUESTIONS_CSV = " + json.dumps(q_text, ensure_ascii=False) + ";\n")
    out.write("window.BUILTIN_EXAM_VOCAB_CSV = " + json.dumps(v_text, ensure_ascii=False) + ";\n")

print(f"更新完成！已將題目庫與選項庫寫入 {out_path}")
