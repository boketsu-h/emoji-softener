"use client";
import { useEffect, useMemo, useState } from "react";
import liff from "@line/liff";

// ====== 小さめのユーティリティ ======
function hashStr(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h << 5) - h + s.charCodeAt(i);
  return h | 0;
}

const RULES: { label: string; re: RegExp }[] = [
  { label: "request", re: /(お願いいたします|お願いします|ご確認(?:ください|お願いします)|いただけます|頂けます|ご対応(?:お願いします|ください)|お願い申し上げます)/ },
  { label: "confirm", re: /(でしょうか|ますか|よろしいでしょうか|ご都合(?:いかが|如何))/ },
  { label: "apology", re: /(申し訳ございません|失礼いたしました|失礼しました|恐れ入りますが)/ },
  { label: "thanks", re: /(ありがとうございます|感謝|助かります|お忙しいところ)/ },
  { label: "info", re: /(締切|〆切|期限|集合|時間|場所|会場|日程|変更|連絡|配布|提出|確認)/ },
  { label: "polite", re: /(です|ます|でした|でございます)/ },
];

const EMOJIS: Record<string, string[]> = {
  request: ["🙏", "🙇‍♀️", "🙇‍♂️", "📌"],
  confirm: ["❓", "🔍", "📝"],
  apology: ["🙇‍♂️", "🙇‍♀️", "😥"],
  thanks: ["🙏", "😊", "✨"],
  info: ["📢", "📅", "⏰", "📍"],
  polite: ["🙂", "😊", "✨"],
  default: ["🙂"],
};

const CONTEXT_WEIGHT: Record<string, string[]> = {
  normal: [],
  deadline: ["info", "confirm"],
  thanks: ["thanks"],
  apology: ["apology"],
};

function endsWithEmoji(s: string) {
  return /\p{Extended_Pictographic}$/u.test(s.trim());
}

function tokenize(text: string): { type: "sentence" | "newline"; value: string }[] {
  const lines = text.split(/\n/);
  const out: { type: "sentence" | "newline"; value: string }[] = [];
  for (const line of lines) {
    const parts = line.split(/(?<=[。．！!？\?])/u); // 句点・感嘆・疑問の直後で分割
    for (const p of parts) {
      const s = p.trim();
      if (s.length) out.push({ type: "sentence", value: s });
    }
    out.push({ type: "newline", value: "\n" });
  }
  out.pop(); // 末尾の改行を削除
  return out;
}

function pickLabel(sentence: string, context: keyof typeof CONTEXT_WEIGHT) {
  // コンテキスト優先
  const prefs = CONTEXT_WEIGHT[context] ?? [];
  for (const pref of prefs) {
    if (pref === "info" && /締切|〆切|期限|集合|時間|場所|会場|日程|提出/u.test(sentence)) return "info";
    if (pref === "thanks" && /ありがとう|感謝/u.test(sentence)) return "thanks";
    if (pref === "apology" && /すみません|申し訳/u.test(sentence)) return "apology";
    if (pref === "confirm" && /でしょうか|ますか|確認/u.test(sentence)) return "confirm";
  }
  // 通常規則
  for (const rule of RULES) if (rule.re.test(sentence)) return rule.label;
  return "default";
}

function pickEmoji(sentence: string, context: keyof typeof CONTEXT_WEIGHT) {
  const label = pickLabel(sentence, context);
  const list = EMOJIS[label] ?? EMOJIS.default;
  const idx = Math.abs(hashStr(sentence)) % list.length;
  return list[idx];
}

function soften(text: string, context: keyof typeof CONTEXT_WEIGHT) {
  const tokens = tokenize(text);
  return tokens
    .map((t) => {
      if (t.type === "newline") return t.value;
      const s = t.value;
      if (endsWithEmoji(s)) return s; // すでに絵文字があるなら何もしない
      const e = pickEmoji(s, context);
      return s.replace(/\s+$/u, "") + " " + e;
    })
    .join("");
}

export default function Page() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [context, setContext] = useState<keyof typeof CONTEXT_WEIGHT>("normal");
  const [input, setInput] = useState(
    "本日のミーティングは18:00から部室で行います。\n出欠のご連絡をお願いします。\n初めての方もお気軽にご参加ください。"
  );

  // LIFF 初期化（ログイン必須にしない：開発しやすくするため）
  useEffect(() => {
    const init = async () => {
      try {
        if (!process.env.NEXT_PUBLIC_LIFF_ID) {
          setError("NEXT_PUBLIC_LIFF_ID が未設定です (.env.local) を確認してください。");
          setReady(true);
          return;
        }
        await liff.init({ liffId: process.env.NEXT_PUBLIC_LIFF_ID });
        // ログインしていなければ、LINE外ブラウザでは未ログインのままでも使えるようにする
        // LINEアプリ内から開いた時のみ自動ログイン
        if (liff.isInClient() && !liff.isLoggedIn()) {
          liff.login();
          return;
        }
        setReady(true);
      } catch (e: any) {
        setError(String(e?.message || e));
        setReady(true);
      }
    };
    init();
  }, []);

  const output = useMemo(() => soften(input, context), [input, context]);

  const copyOut = async () => {
    try {
      await navigator.clipboard.writeText(output);
      alert("やわらか文をコピーしました。LINEに貼り付けてください。");
    } catch (e) {
      alert("コピーに失敗しました。手動で選択してください。");
    }
  };

  return (
    <main className="min-h-screen bg-white text-gray-900 p-4 md:p-8">
      <div className="max-w-2xl mx-auto grid gap-4">
        <h1 className="text-2xl font-bold">敬語の文末に絵文字を自動付与</h1>
        <p className="text-sm text-gray-600">
          入力は端末内で処理され、サーバーに送信しません（MVP）。
        </p>

        {!ready && (
          <div className="p-3 rounded-lg bg-gray-100">初期化中…</div>
        )}
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700">
            初期化エラー: {error}
          </div>
        )}

        <label className="text-sm font-medium">シチュエーション</label>
        <select
          value={context}
          onChange={(e) => setContext(e.target.value as any)}
          className="border rounded-lg p-2"
        >
          <option value="normal">通常連絡</option>
          <option value="deadline">締切・リマインド</option>
          <option value="thanks">お礼・感謝</option>
          <option value="apology">お詫び</option>
        </select>

        <label className="text-sm font-medium mt-2">入力（敬語の文章）</label>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          rows={8}
          className="w-full border rounded-2xl p-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
          placeholder="ここに文章を貼り付けてください"
        />

        <div>
          <label className="text-sm font-medium">出力（絵文字付与後）</label>
          <pre className="whitespace-pre-wrap border rounded-2xl p-3 bg-gray-50">
            {output}
          </pre>
        </div>

        <div className="flex gap-3">
          <button
            onClick={copyOut}
            className="px-4 py-2 rounded-xl shadow bg-black text-white hover:opacity-90"
          >
            コピー
          </button>
        </div>

        <details className="mt-4">
          <summary className="cursor-pointer text-sm text-gray-600">ルール概要</summary>
          <ul className="list-disc pl-5 text-sm text-gray-700 mt-2">
            <li>句読点（。！？」など）ごと、または改行ごとに1文扱い</li>
            <li>文末にすでに絵文字があれば追加しない</li>
            <li>依頼/確認/謝罪/感謝/情報の語彙に応じて候補を選択</li>
            <li>同じ文でも毎回同じ絵文字になるよう軽いハッシュで選択</li>
          </ul>
        </details>
      </div>
    </main>
  );
}

