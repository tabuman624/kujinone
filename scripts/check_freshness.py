"""データが新しいかを確かめる（2026-12-23）。

毎日の取り込み（.github/workflows/scrape.yml）の最後に動く。止まっているものがあれば exit 1 で
GitHub Actions を失敗させ、GitHub からオーナーにメールが届くようにする。ふだんは何も届かない。

以前は、取り込みや相場の更新が止まっても、どこもエラーにならなかった（0件でも「成功」で終わっていた）。
サイトを放っておいても、止まったときだけ気づけるようにするための見張り。

確かめること（どれか1つでも当てはまれば失敗）：
1. 相場の記録（price_history）が、STALE_DAYS 日より前で止まっている
   → Vercel の cron（/api/cron/update-prices）が動いていない
2. 賞の相場（prizes の market_price_updated_at / auction_price_updated_at）が、STALE_DAYS 日更新されていない
   → ③の参考価格の取得と、Vercel の update-prices の両方が止まっている
3. 30〜90日先に発売するくじが、MIN_UPCOMING 本より少ない
   → ①の取り込みで、新しいくじが入ってこなくなっている（一番くじは1〜2か月前に発表される）
4. 相場の記録が、きのうも、おとといも MIN_DAILY_RECORDS 件より少ない（2026-12-27）
   → update-prices がヤフオクに取りに行けていない。計算ページの取り直しで記録が少しは増えるので、1. だけでは気づけない
     （12/22〜12/26 に毎晩の取得の多くが取れなくなったとき、1. も 2. も鳴らなかった。ふだんは1日 80〜140 件）
5. Happyくじのいちばん新しい発売日（発売前のものも含む）が、HAPPY_STALE_DAYS 日より前（2026-12-27）
   → ①b の取り込み（scrape_other_kuji.py）で、新しいくじが入ってこなくなっている
     （3. の Happyくじ版。Happyくじは月に1〜2本で、発売と発売の間は最大78日（2024年1〜3月）あいたので、90日にする）

読むだけ。anon key で足りる（ほかのスクリプトと同じ公開用の鍵）。
"""
import json
import os
import sys
import urllib.request
from datetime import date, datetime, timedelta, timezone

SUPABASE_URL = os.environ.get("SUPABASE_URL", "https://jydztbogaxevxjsdjohy.supabase.co")
ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp5ZHp0Ym9nYXhldnhqc2Rqb2h5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg3MDg5NzQsImV4cCI6MjA5NDI4NDk3NH0.9X1C_EwKKXk0h_g0ONNLT53BZctO9zu7o-2oLlZbl2s"
SUPABASE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or os.environ.get("SUPABASE_KEY", ANON_KEY)

STALE_DAYS = 3
MIN_UPCOMING = 3
MIN_DAILY_RECORDS = 40
HAPPY_STALE_DAYS = 90
JST = timezone(timedelta(hours=9))


def get(path):
    req = urllib.request.Request(
        f"{SUPABASE_URL}/rest/v1/{path}",
        headers={"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}"},
    )
    with urllib.request.urlopen(req, timeout=30) as res:
        return json.load(res)


def count(path):
    req = urllib.request.Request(
        f"{SUPABASE_URL}/rest/v1/{path}",
        headers={
            "apikey": SUPABASE_KEY,
            "Authorization": f"Bearer {SUPABASE_KEY}",
            "Prefer": "count=exact",
            "Range": "0-0",
        },
    )
    with urllib.request.urlopen(req, timeout=30) as res:
        # Content-Range: 0-0/123（0件のときは */0）
        return int(res.headers.get("Content-Range", "*/0").split("/")[-1])


def latest(table, column):
    rows = get(f"{table}?select={column}&{column}=not.is.null&order={column}.desc&limit=1")
    return rows[0][column] if rows else None


def main():
    now = datetime.now(JST)
    today = now.date()
    problems = []

    # 1. 相場の記録
    recorded = latest("price_history", "recorded_at")
    print(f"相場の記録（price_history）の最新：{recorded}")
    if not recorded or date.fromisoformat(recorded[:10]) < today - timedelta(days=STALE_DAYS):
        problems.append(
            f"相場の記録が {recorded} で止まっています。GitHub Actions の「毎晩の落札の相場の取得」（update-prices.yml）が動いているか確かめてください。"
        )

    # 2. 賞の相場の更新
    stamps = [s for s in (latest("prizes", "market_price_updated_at"), latest("prizes", "auction_price_updated_at")) if s]
    newest = max((datetime.fromisoformat(s.replace("Z", "+00:00")) for s in stamps), default=None)
    print(f"賞の相場の更新の最新：{newest.astimezone(JST).isoformat() if newest else None}")
    if not newest or newest < now - timedelta(days=STALE_DAYS):
        problems.append(
            "賞の相場が更新されていません。③の販売価格の取得（fetch_prize_prices.py）と、GitHub Actions の「毎晩の落札の相場の取得」（update-prices.yml）を確かめてください。"
        )

    # 3. これから発売のくじ
    lo, hi = today + timedelta(days=30), today + timedelta(days=90)
    upcoming = get(f"kuji?select=id&release_at=gte.{lo.isoformat()}&release_at=lt.{hi.isoformat()}")
    print(f"{lo}〜{hi} に発売するくじ：{len(upcoming)}本")
    if len(upcoming) < MIN_UPCOMING:
        problems.append(
            f"30〜90日先に発売するくじが {len(upcoming)} 本しかありません。①の取り込み（scrape_and_register.py）で新しいくじが入っていない可能性があります。"
        )

    # 4. 1日あたりの相場の記録の数
    daily = {d: count(f"price_history?select=prize_id&recorded_at=eq.{d.isoformat()}") for d in (today - timedelta(days=1), today - timedelta(days=2))}
    print("相場の記録の数：" + "、".join(f"{d} {n}件" for d, n in daily.items()))
    if all(n < MIN_DAILY_RECORDS for n in daily.values()):
        problems.append(
            f"相場の記録が2日続けて {MIN_DAILY_RECORDS} 件より少ないです。Vercel のログで update-prices の「yahoo」（取りに行けなかった理由）を確かめてください。"
        )

    # 5. Happyくじ
    rows = get("other_kuji?select=release_at&brand=eq.happy&release_at=not.is.null&order=release_at.desc&limit=1")
    happy_latest = rows[0]["release_at"] if rows else None
    print(f"Happyくじのいちばん新しい発売日：{happy_latest}")
    if not happy_latest or date.fromisoformat(happy_latest) < today - timedelta(days=HAPPY_STALE_DAYS):
        problems.append(
            f"Happyくじのいちばん新しい発売日が {happy_latest} です。①b の取り込み（scrape_other_kuji.py）で新しいくじが入っていない可能性があります。"
        )

    if problems:
        for p in problems:
            # ::error:: は GitHub Actions の画面と、失敗のメールの要約に出る
            print(f"::error::{p}")
        sys.exit(1)
    print("データはどれも新しいです。")


if __name__ == "__main__":
    main()
