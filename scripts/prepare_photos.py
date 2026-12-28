#!/usr/bin/env python3
"""
Convert curated wedding/proposal photos from the source folder into
optimized WebP full-size and thumbnail assets, automatically respecting
EXIF orientation and writing photos.js with exact per-photo dimensions/aspect.
"""
from concurrent.futures import ThreadPoolExecutor
import json
import os
import subprocess
import sys

SRC_DIR = "/Users/oaowally123/Downloads/婚禮"
OUT_DIR = "/Users/oaowally123/Downloads/婚禮相片"

# 40 curated photos across 6 story boxes (fits the 40-slot Kodak Carousel tray cleanly)
CURATED = [
    # Box 1: 幕後場佈 (6)
    ("DSC02220.JPG", "幕後場佈", "MARRY ME 場佈全景", "夜晚戶外庭院的白色愛心氣球與 MARRY ME 燈牌"),
    ("DSC02245.JPG", "幕後場佈", "燈串下的白色愛心", "暖黃燈串點亮整座求婚庭院"),
    ("DSC02255.JPG", "幕後場佈", "點亮燈牌的幕後", "親友跪地整理 MARRY ME 燈泡的幕後瞬間"),
    ("DSC02270.JPG", "幕後場佈", "草地上的秘密集合", "好友們在樹影下確認進場流程"),
    ("DSC02295.JPG", "幕後場佈", "燭光與氣球拱門", "佈置完成的白色氣球愛心與滿地燭光"),
    ("DSC02305.JPG", "幕後場佈", "黑帳棚外的準備", "親友們在帳棚旁開心等待女主角登場"),

    # Box 2: 等待進場 (6)
    ("DSC02265.JPG", "等待進場", "換上藍色西裝", "男主角在室內整理藍色西裝準備登場"),
    ("DSC02277.JPG", "等待進場", "再看一次手稿", "站在愛心氣球前低頭複習求婚詞"),
    ("DSC02280.JPG", "等待進場", "拱門前的靜候", "深呼吸等待最關鍵的一刻"),
    ("DSC02290.JPG", "等待進場", "站在花瓣中央", "站在燭光花瓣圍成的舞台中央"),
    ("DSC02293.JPG", "等待進場", "捧著玫瑰等待", "手抱紅玫瑰捧花站在 MARRY ME 前"),
    ("DSC02315.JPG", "等待進場", "一切就緒", "拿著麥克風與大捧紅玫瑰向全場致意"),

    # Box 3: 玫瑰大道 (6)
    ("DSC02325.JPG", "玫瑰大道", "列隊迎賓的朋友們", "好友們手持單支紅玫瑰沿著燈道排開"),
    ("DSC02330.JPG", "玫瑰大道", "紅玫瑰花道", "星光點點的草地小徑與紅玫瑰隊伍"),
    ("DSC02340.JPG", "玫瑰大道", "接過第一束玫瑰", "女主角接過好友遞上的紅玫瑰驚喜不已"),
    ("DSC02345.JPG", "玫瑰大道", "一路上的祝福", "沿路收下每位親友親手送上的紅玫瑰"),
    ("DSC02350.JPG", "玫瑰大道", "滿懷紅玫瑰的笑容", "抱著玫瑰與好友相視大笑"),
    ("DSC02352.JPG", "玫瑰大道", "走進燭光之中", "捧著紅玫瑰步向庭院中央"),

    # Box 4: 求婚時刻 (8)
    ("DSC02355.JPG", "求婚時刻", "遞上紅玫瑰捧花", "男主角雙手奉上大束紅玫瑰捧花"),
    ("DSC02358.JPG", "求婚時刻", "披上白紗聆聽", "女主角戴上頭紗專注聽著誓詞"),
    ("DSC02364.JPG", "求婚時刻", "藏不住的笑意", "抱著紅玫瑰笑得燦爛的特寫"),
    ("DSC02369.JPG", "求婚時刻", "念出心裡的話", "男主角拿著麥克風深情唸出求婚詞"),
    ("DSC02370.JPG", "求婚時刻", "字字句句的承諾", "兩人在白色愛心氣球前深情對望"),
    ("DSC02382.JPG", "求婚時刻", "單膝下跪戴上戒指", "單膝跪下為她戴上求婚戒指的瞬間"),
    ("DSC02383.JPG", "求婚時刻", "Yes! 緊緊相擁", "答應求婚後兩人在氣球拱門前緊緊擁抱"),
    ("DSC02385.JPG", "求婚時刻", "喜極而泣的瞬間", "感動落淚的女主角輕靠在男主角身邊"),

    # Box 5: 親友祝福 (6)
    ("DSC02375.JPG", "親友祝福", "感動紅了眼眶", "台下親友看得忍不住擦拭淚水"),
    ("DSC02405.JPG", "親友祝福", "夜空燈串下的見證", "滿場親友在星空燈串下鼓掌祝福"),
    ("DSC02420.JPG", "親友祝福", "閨蜜團合照", "新人與好友們在氣球牆前合影"),
    ("DSC02435.JPG", "親友祝福", "全員大合照", "所有參與求婚的親友齊聚一堂大合照"),
    ("DSC02455.JPG", "親友祝福", "大小朋友的祝福", "抱著小朋友一起留下的溫馨合影"),
    ("DSC02500.JPG", "親友祝福", "比個 YA 慶祝", "與好友開懷比手勢的歡樂合照"),

    # Box 6: 甜蜜留影 (8)
    ("DSC02384.JPG", "甜蜜留影", "微光裡相視而笑", "暖光背影裡兩人溫柔對望"),
    ("DSC02395.JPG", "甜蜜留影", "笑著哭的臉龐", "兩人一起拿著麥克風分享喜悅"),
    ("DSC02400.JPG", "甜蜜留影", "最真摯的眼淚", "笑中帶淚緊依在一起的近距離特寫"),
    ("DSC02460.JPG", "甜蜜留影", "偷偷親一下臉頰", "女主角俏皮親吻男主角臉頰的抓拍"),
    ("DSC02484.JPG", "甜蜜留影", "頭靠著頭的幸福", "臉貼著臉微笑抱著紅玫瑰捧花"),
    ("DSC02486.JPG", "甜蜜留影", "定格這一晚", "在氣球與燈牌前留下的直幅雙人肖像"),
    ("DSC02490.JPG", "甜蜜留影", "坐在燭光與花瓣間", "兩人並肩坐在滿地玫瑰花瓣與蠟燭前"),
    ("DSC02510.JPG", "甜蜜留影", "餘韻未盡的燭火", "散場後小花童在 MARRY ME 燈牌前吹蠟燭"),
]


def probe_size(path):
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height",
            "-of",
            "json",
            path,
        ],
        text=True,
    )
    s = json.loads(out)["streams"][0]
    return int(s["width"]), int(s["height"])


def convert_one(src_path, dst_path, max_edge, qv):
    # ffmpeg automatically applies EXIF rotation on JPEG decode; stripping metadata avoids double rotation
    vf = f"scale='if(gte(iw,ih),min({max_edge},iw),-2)':'if(gte(iw,ih),-2,min({max_edge},ih))'"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-i",
            src_path,
            "-vf",
            vf,
            "-map_metadata",
            "-1",
            "-q:v",
            str(qv),
            dst_path,
        ],
        check=True,
    )


def main():
    full_dir = os.path.join(OUT_DIR, "photos")
    thumb_dir = os.path.join(OUT_DIR, "photos", "thumb")
    os.makedirs(full_dir, exist_ok=True)
    os.makedirs(thumb_dir, exist_ok=True)

    def process_item(item):
        idx, (filename, box, place, alt) = item
        src = os.path.join(SRC_DIR, filename)
        if not os.path.exists(src):
            raise FileNotFoundError(src)
        fid = f"{idx:02d}"
        full_out = os.path.join(full_dir, f"{fid}.jpg")
        thumb_out = os.path.join(thumb_dir, f"{fid}.jpg")
        convert_one(src, full_out, max_edge=1920, qv=3)
        convert_one(src, thumb_out, max_edge=640, qv=5)
        w, h = probe_size(full_out)
        aspect = round(w / h, 4)
        return {
            "file": fid,
            "source": filename,
            "box": box,
            "place": place,
            "alt": alt,
            "w": w,
            "h": h,
            "aspect": aspect,
        }

    with ThreadPoolExecutor(max_workers=6) as pool:
        entries = list(pool.map(process_item, enumerate(CURATED, start=1)))

    for e in entries:
        print(f"[{e['file']}/{len(CURATED):02d}] {e['source']} -> {e['w']}x{e['h']} (aspect={e['aspect']}) [{e['box']}] {e['place']}")

    js_lines = [
        "// Curated proposal & wedding slide collection.",
        "// Each slide carries its true aspect ratio (w / h) so mounts, projection gate, beam, and wall prints adapt per photo.",
        "export const photos = [",
    ]
    for e in entries:
        js_lines.append(
            f'  {{ file: "{e["file"]}", box: {json.dumps(e["box"], ensure_ascii=False)}, '
            f'place: {json.dumps(e["place"], ensure_ascii=False)}, '
            f'alt: {json.dumps(e["alt"], ensure_ascii=False)}, '
            f'w: {e["w"]}, h: {e["h"]}, aspect: {e["aspect"]} }},'
        )
    js_lines.append("];\n")

    with open(os.path.join(OUT_DIR, "photos.js"), "w", encoding="utf-8") as f:
        f.write("\n".join(js_lines))

    # Build a verification contact sheet of the 40 generated thumbnails
    scratch = "/Users/oaowally123/.gemini/antigravity/brain/74969779-ba83-4e40-9ac6-879a5cd2fbf7/scratch"
    os.makedirs(scratch, exist_ok=True)
    inputs, filters = [], []
    for i, e in enumerate(entries):
        p = os.path.join(thumb_dir, f"{e['file']}.jpg")
        inputs.extend(["-i", p])
        tag = f"{e['file']} {'P' if e['aspect'] < 1 else 'L'}"
        filters.append(
            f"[{i}:v]scale=240:180:force_original_aspect_ratio=decrease,"
            f"pad=240:180:(ow-iw)/2:(oh-ih)/2:color=#111111,"
            f"drawtext=text='{tag}':x=6:y=6:fontsize=16:fontcolor=white:box=1:boxcolor=black@0.65[v{i}]"
        )
    layout = "|".join(f"{(i % 8) * 240}_{(i // 8) * 180}" for i in range(len(entries)))
    concat = "".join(f"[v{i}]" for i in range(len(entries))) + f"xstack=inputs={len(entries)}:layout={layout}[out]"
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error"]
        + inputs
        + ["-filter_complex", ";".join(filters + [concat]), "-map", "[out]", "-q:v", "4", os.path.join(scratch, "curated_40.jpg")],
        check=True,
    )
    print("Wrote photos.js and curated_40.jpg verification sheet.")


if __name__ == "__main__":
    main()
