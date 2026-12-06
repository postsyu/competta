import { useCallback, useEffect, useState } from "react";
import { ApiError, dashboardUrl, inviteUrl, rpc } from "../api";
import { useSession } from "../auth";
import {
  ErrorBox,
  Loading,
  Page,
  Switch,
  copyText,
  toast,
} from "../components";
import GoogleLogin from "../GoogleLogin";
import { t } from "../i18n";
import { inviteMessage } from "../invite";
import { MEMBER_NAME_MAX, parseMemberLines } from "../members";
import { navigate, scrollToHash } from "../router";
import type { CompeAdmin, CompeStatus, JoinMode } from "../types";
import { HoleNo } from "../views";
import { formatDate } from "../stats";
import { isHttpsUrl } from "../overview";

const HOLES = Array.from({ length: 18 }, (_, i) => i + 1);
const HOLE_KINDS = ["english", "longest", "nearest"] as const;
const HOLE_LABEL = {
  english: "englishHole",
  longest: "longest",
  nearest: "nearest",
} as const;

/** コンペ設定（主催者）。F-10〜F-17、4.3 */
export default function CompeEdit({ id }: { id: string }) {
  const { session, ready } = useSession();
  const [form, setForm] = useState<CompeAdmin | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  const load = useCallback(async () => {
    try {
      const c = await rpc<CompeAdmin>("api_get_competition_admin", {
        p_id: id,
      });
      setForm(c);
      setDirty(false);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.code : "unknown");
    }
  }, [id]);

  // 「#members」などで開かれたら、その欄まで移る（最初の読み込みのときだけ）
  const loaded = form !== null;
  useEffect(() => {
    if (loaded) scrollToHash();
  }, [loaded]);

  useEffect(() => {
    if (ready && session) load();
  }, [ready, session, load]);

  // 保存していない変更があるときは、画面を閉じる前に確認する
  useEffect(() => {
    if (!dirty) return;
    const on = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", on);
    return () => window.removeEventListener("beforeunload", on);
  }, [dirty]);

  if (ready && !session) {
    return (
      <Page title={t("compeSettings")} back="/my">
        <div className="card center">
          <GoogleLogin next={`/c/${id}/edit`} className="btn primary big" />
        </div>
      </Page>
    );
  }

  if (!form) {
    return (
      <Page title={t("compeSettings")} back="/my">
        {error ? (
          <ErrorBox
            code={error}
            onRetry={
              error === "forbidden" || error === "not_found" ? undefined : load
            }
          />
        ) : (
          <Loading />
        )}
      </Page>
    );
  }

  const update = (patch: Partial<CompeAdmin>) => {
    setForm({ ...form, ...patch });
    setDirty(true);
  };

  const save = async () => {
    if (!isHttpsUrl(form.course_url) || !isHttpsUrl(form.access_url)) {
      setError("invalid_url");
      window.scrollTo(0, 0);
      return;
    }
    if (form.status === "finished" && !window.confirm(t("confirmFinish")))
      return;
    setBusy(true);
    setError(null);
    try {
      await rpc("api_save_competition", {
        p_id: id,
        p_data: {
          name: form.name,
          event_date: form.event_date,
          course: form.course,
          status: form.status,
          local_rules: form.local_rules,
          notice: form.notice,
          course_url: form.course_url.trim(),
          access_url: form.access_url.trim(),
          previous_compe_id: form.previous_compe_id,
          auto_status: form.auto_status,
          groups: form.groups,
          members: form.members.map((m) => ({
            id: m.id ?? null,
            name: m.name.trim(),
            group: m.group,
          })),
          holes: form.holes,
          custom_penalties: form.custom_penalties
            .filter((p) => p.name.trim())
            .map((p) => ({ id: p.id ?? null, name: p.name, hidden: p.hidden })),
          display: {
            longest: form.display.longest,
            nearest: form.display.nearest,
            hidden_standard: form.standard_penalties
              .filter((x) => x.hidden)
              .map((x) => x.code),
          },
          olympic: form.olympic,
          scoring_enabled: form.scoring_enabled,
          checklist_enabled: form.checklist_enabled,
        },
      });
      toast(t("saved"));
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.code : "unknown");
      window.scrollTo(0, 0);
    } finally {
      setBusy(false);
    }
  };

  const deleteCompe = async () => {
    if (!window.confirm(t("confirmDeleteCompe", { name: form.name }))) return;
    try {
      await rpc("api_delete_competition", { p_id: id });
      toast(t("compeDeleted"));
      navigate("/my", { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.code : "unknown");
    }
  };

  return (
    <Page
      title={t("compeSettings")}
      back={`/c/${id}/home`}
      help="manual#settings"
      footer={
        <div className="sticky-footer">
          {dirty && <p className="hint center-text">{t("unsaved")}</p>}
          <button
            className="btn primary big block"
            disabled={busy}
            onClick={save}
          >
            {busy ? t("saving") : t("save")}
          </button>
        </div>
      }
    >
      {error && <ErrorBox code={error} />}

      <ToTop />
      <nav id="sec-toc" className="card toc-card" aria-label={t("tocLabel")}>
        <h2>{t("tocLabel")}</h2>
        <p className="hint">{t("tocHint")}</p>
        <div className="toc">
          {(
            [
              ["invite", "inviteTitle"],
              ["basic", "basicInfo"],
              ["members", "membersTitle"],
              ["holes", "targetHoles"],
              ["penalties", "customPenalties"],
              ["display", "displaySettings"],
              ["olympic", "olympicSettings"],
              ["overview", "overviewShort"],
              ["features", "featuresShort"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              className="toc-chip"
              onClick={() =>
                document
                  .getElementById(`sec-${k}`)
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
            >
              <span aria-hidden="true">↓ </span>
              {t(label)}
            </button>
          ))}
        </div>
      </nav>

      <InviteCard form={form} onChanged={load} />

      <section className="card form" id="sec-basic">
        <h2>{t("basicInfo")}</h2>
        <label>
          {t("compeName")}
          <input
            value={form.name}
            maxLength={80}
            onChange={(e) => update({ name: e.target.value })}
          />
        </label>
        <label>
          {t("eventDate")}
          <input
            type="date"
            value={form.event_date}
            onChange={(e) => update({ event_date: e.target.value })}
          />
        </label>
        <label>
          {t("course")}
          <input
            value={form.course}
            maxLength={80}
            onChange={(e) => update({ course: e.target.value })}
          />
        </label>
        <label>
          {t("courseUrl")}
          <input
            type="url"
            inputMode="url"
            value={form.course_url}
            maxLength={300}
            placeholder="https://"
            onChange={(e) => update({ course_url: e.target.value })}
          />
        </label>
        <label>
          {t("accessUrl")}
          <input
            type="url"
            inputMode="url"
            value={form.access_url}
            maxLength={300}
            placeholder="https://"
            onChange={(e) => update({ access_url: e.target.value })}
          />
        </label>
        <p className="hint">{t("courseUrlHint")}</p>
        <label>
          {t("status")}
          <select
            value={form.status}
            onChange={(e) => update({ status: e.target.value as CompeStatus })}
          >
            {(["preparing", "active", "finished"] as const).map((s) => (
              <option key={s} value={s}>
                {t(`status_${s}`)}
              </option>
            ))}
          </select>
        </label>
      </section>

      <MembersCard form={form} update={update} />

      <section className="card" id="sec-holes">
        <h2>{t("targetHoles")}</h2>
        {HOLE_KINDS.map((k) => (
          <div key={k} className="hole-pick">
            <span className={`kind kind-${k}`}>{t(HOLE_LABEL[k])}</span>
            <div className="hole-grid">
              {HOLES.map((h) => {
                const on = form.holes[k].includes(h);
                return (
                  <button
                    key={h}
                    className={on ? "on" : ""}
                    aria-pressed={on}
                    onClick={() =>
                      update({
                        holes: {
                          ...form.holes,
                          [k]: on
                            ? form.holes[k].filter((x) => x !== h)
                            : [...form.holes[k], h].sort((a, b) => a - b),
                        },
                      })
                    }
                  >
                    <HoleNo hole={h} restart={form.holes.back_restart} />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <Switch
          label={t("backRestart")}
          on={!!form.holes.back_restart}
          onChange={(v) => update({ holes: { ...form.holes, back_restart: v } })}
        />
        <p className="hint">{t("backRestartHint")}</p>
      </section>

      <section className="card" id="sec-penalties">
        <h2>{t("customPenalties")}</h2>
        <p className="hint">{t("standardPenalties")}</p>
        {form.custom_penalties.map((p, i) => (
          <div key={p.id ?? `new-${i}`} className="row gap">
            <input
              value={p.name}
              placeholder={t("customPenaltyName")}
              maxLength={30}
              onChange={(e) =>
                update({
                  custom_penalties: form.custom_penalties.map((x, j) =>
                    j === i ? { ...x, name: e.target.value } : x,
                  ),
                })
              }
            />
            <button
              className="btn small danger"
              onClick={() => {
                if (
                  p.used > 0 &&
                  !window.confirm(
                    t("confirmDeletePenalty", { name: p.name, n: p.used }),
                  )
                )
                  return;
                update({
                  custom_penalties: form.custom_penalties.filter(
                    (_, j) => j !== i,
                  ),
                });
              }}
            >
              {t("removeMember")}
            </button>
          </div>
        ))}
        <button
          className="btn"
          disabled={
            form.custom_penalties.length >= form.limits.custom_penalties
          }
          onClick={() =>
            update({
              custom_penalties: [
                ...form.custom_penalties,
                { name: "", used: 0, hidden: false },
              ],
            })
          }
        >
          ＋ {t("addPenalty")}
        </button>
      </section>

      <section className="card" id="sec-display">
        <h2>{t("displaySettings")}</h2>
        <p className="hint">{t("displaySettingsHint")}</p>
        <div className="switch-list">
          <Switch
            label={t("longest")}
            on={form.display.longest}
            onChange={(v) =>
              update({ display: { ...form.display, longest: v } })
            }
          />
          <Switch
            label={t("nearest")}
            on={form.display.nearest}
            onChange={(v) =>
              update({ display: { ...form.display, nearest: v } })
            }
          />
          {form.standard_penalties.map((sp) => (
            <Switch
              key={sp.code}
              label={sp.name}
              on={!sp.hidden}
              onChange={(v) =>
                update({
                  standard_penalties: form.standard_penalties.map((x) =>
                    x.code === sp.code ? { ...x, hidden: !v } : x,
                  ),
                })
              }
            />
          ))}
          {form.custom_penalties.map((cp, i) =>
            cp.name.trim() ? (
              <Switch
                key={cp.id ?? `new-${i}`}
                label={cp.name}
                on={!cp.hidden}
                onChange={(v) =>
                  update({
                    custom_penalties: form.custom_penalties.map((x, j) =>
                      j === i ? { ...x, hidden: !v } : x,
                    ),
                  })
                }
              />
            ) : null,
          )}
        </div>
      </section>

      <section className="card" id="sec-olympic">
        <h2>{t("olympicSettings")}</h2>
        <p className="hint">{t("olympicSettingsHint")}</p>
        <div className="switch-list">
          <Switch
            label={t("olympicEnable")}
            on={form.olympic.enabled}
            onChange={(v) =>
              update({ olympic: { ...form.olympic, enabled: v } })
            }
          />
          {form.olympic.enabled && (
            <>
              <Switch
                label={t("olympicSandOpt")}
                on={form.olympic.sand}
                onChange={(v) =>
                  update({ olympic: { ...form.olympic, sand: v } })
                }
              />
              <Switch
                label={t("olympicKuzutetsuOpt")}
                on={form.olympic.kuzutetsu}
                onChange={(v) =>
                  update({ olympic: { ...form.olympic, kuzutetsu: v } })
                }
              />
            </>
          )}
        </div>
      </section>

      <section className="card form" id="sec-overview">
        <h2>{t("overviewSettings")}</h2>
        <p className="hint">{t("overviewSettingsHint")}</p>
        <label>
          {t("notice")}
          <textarea
            rows={4}
            maxLength={500}
            value={form.notice}
            placeholder={t("noticePlaceholder")}
            onChange={(e) => update({ notice: e.target.value })}
          />
        </label>
        <p className="hint">
          {t("noticePrivacy")} （{form.notice.length}/500）
        </p>
        <label>
          {t("localRules")}
          <textarea
            rows={6}
            maxLength={2000}
            value={form.local_rules}
            onChange={(e) => update({ local_rules: e.target.value })}
          />
        </label>
        <label>
          {t("previousRecord")}
          <select
            value={form.previous_compe_id ?? ""}
            onChange={(e) => update({ previous_compe_id: e.target.value || null })}
          >
            <option value="">{t("previousNone")}</option>
            {form.previous_candidates.map((p) => (
              <option key={p.id} value={p.id}>
                {formatDate(p.event_date)} {p.name}
              </option>
            ))}
          </select>
        </label>
        <p className="hint">
          {form.previous_candidates.length ? t("previousHint") : t("previousNoCandidates")}
        </p>
      </section>

      <section className="card" id="sec-features">
        <h2>{t("featuresSettings")}</h2>
        <Switch
          label={t("useScoring")}
          on={form.scoring_enabled}
          onChange={(v) => update({ scoring_enabled: v })}
        />
        <p className="hint">{t("scoringCardLead")}</p>
        <Switch
          label={t("useChecklist")}
          on={form.checklist_enabled}
          onChange={(v) => update({ checklist_enabled: v })}
        />
        <p className="hint">{t("checklistCardLead")}</p>
        <Switch
          label={t("useAutoStatus")}
          on={form.auto_status}
          onChange={(v) => update({ auto_status: v })}
        />
        <p className="hint">{t("autoStatusHint")}</p>
      </section>

      <section className="card">
        <h2>{t("dangerZone")}</h2>
        <p className="hint">{t("autoDeleteNote", { date: form.delete_on })}</p>
        <button className="btn danger block" onClick={deleteCompe}>
          {t("deleteCompe")}
        </button>
      </section>
    </Page>
  );
}

// ---- 下までスクロールしたら「設定の項目へ」戻るボタンを出す ----------------------------
function ToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > 600);
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  if (!show) return null;
  return (
    <button
      type="button"
      className="to-top"
      onClick={() =>
        document
          .getElementById("sec-toc")
          ?.scrollIntoView({ behavior: "smooth", block: "start" })
      }
    >
      {t("backToToc")}
    </button>
  );
}

// ---- 招待（参加のしかた・招待URL・案内文） -----------------------------------
// 参加のしかたは他の設定と別に、すぐ保存する（パスワード変更で入力ミスの停止も解除される）
function InviteCard({
  form,
  onChanged,
}: {
  form: CompeAdmin;
  onChanged: () => Promise<void>;
}) {
  const [mode, setMode] = useState<JoinMode>(form.join_mode);
  const [pw, setPw] = useState(form.join_password);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed =
    mode !== form.join_mode ||
    (mode === "password" && pw.trim() !== form.join_password);

  useEffect(() => {
    setMode(form.join_mode);
    setPw(form.join_password);
  }, [form.join_mode, form.join_password]);

  const invite = inviteUrl(form.invite_token);
  const dash = dashboardUrl(form.public_token);
  const message = inviteMessage(form);

  const applyJoin = async () => {
    setBusy(true);
    setError(null);
    try {
      await rpc("api_set_join", {
        p_id: form.id,
        p_mode: mode,
        p_password: mode === "password" ? pw.trim() : null,
      });
      toast(t("joinSaved"));
      await onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.code : "unknown");
    } finally {
      setBusy(false);
    }
  };

  const regenerate = async () => {
    if (!window.confirm(t("confirmRegenerate"))) return;
    try {
      await rpc("api_regenerate_invite", { p_id: form.id });
      toast(t("regenerated"));
      await onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.code : "unknown");
    }
  };

  return (
    <section className="card" id="sec-invite">
      <h2>{t("inviteTitle")}</h2>
      {form.join_blocked && <p className="notice">{t("joinBlocked")}</p>}
      {error && <ErrorBox code={error} />}

      <div className="form">
        <span className="field-label">{t("joinMode")}</span>
        <label className="inline">
          <input
            type="radio"
            name="join_mode"
            checked={mode === "password"}
            onChange={() => setMode("password")}
          />
          {t("joinModePassword")}
        </label>
        <label className="inline">
          <input
            type="radio"
            name="join_mode"
            checked={mode === "none"}
            onChange={() => setMode("none")}
          />
          {t("joinModeNone")}
        </label>
        {mode === "none" && <p className="notice">{t("joinModeNoneWarn")}</p>}
        {mode === "password" && (
          <label>
            {t("joinPassword")}
            <input
              value={pw}
              maxLength={20}
              inputMode="text"
              autoComplete="off"
              onChange={(e) => setPw(e.target.value)}
            />
            <small className="muted">{t("joinPasswordHint")}</small>
          </label>
        )}
        {changed && (
          <button className="btn primary" disabled={busy} onClick={applyJoin}>
            {busy ? t("saving") : t("applyJoin")}
          </button>
        )}
      </div>

      <h3>{t("inviteUrl")}</h3>
      <div className="url-box">
        <code>{invite}</code>
        <button
          className="btn small"
          onClick={() => (
            copyText(invite),
            void rpc("api_mark_invite_shared", { p_id: form.id }).catch(
              () => {},
            )
          )}
        >
          {t("copy")}
        </button>
      </div>
      <button
        className="btn primary block"
        disabled={changed}
        onClick={() => (
          copyText(message),
          void rpc("api_mark_invite_shared", { p_id: form.id }).catch(() => {})
        )}
      >
        {t("copyInvite")}
      </button>
      <p className="hint">
        {t("memberLastDay", { date: form.member_last_day })}
      </p>

      <h3>{t("dashboardUrl")}</h3>
      <div className="url-box">
        <code>{dash}</code>
        <button className="btn small" onClick={() => copyText(dash)}>
          {t("copy")}
        </button>
      </div>

      <button className="btn small danger" onClick={regenerate}>
        {t("regenerateInvite")}
      </button>
    </section>
  );
}

// ---- 参加者と組分け -------------------------------------------------------
function MembersCard({
  form,
  update,
}: {
  form: CompeAdmin;
  update: (p: Partial<CompeAdmin>) => void;
}) {
  const [bulk, setBulk] = useState("");
  const [bulkErrors, setBulkErrors] = useState<string[]>([]);
  const groupNumbers = form.groups.map((g) => g.number);

  const setMember = (
    i: number,
    patch: Partial<CompeAdmin["members"][number]>,
  ) =>
    update({
      members: form.members.map((m, j) => (j === i ? { ...m, ...patch } : m)),
    });

  const removeMember = (i: number) => {
    const m = form.members[i];
    if (
      m.has_data &&
      !window.confirm(t("confirmDeleteMember", { name: m.name }))
    )
      return;
    update({ members: form.members.filter((_, j) => j !== i) });
  };

  const addGroup = () => {
    const next = (groupNumbers.length ? Math.max(...groupNumbers) : 0) + 1;
    update({ groups: [...form.groups, { number: next, start_time: "" }] });
  };

  const removeGroup = (n: number) =>
    update({
      groups: form.groups.filter((g) => g.number !== n),
      members: form.members.map((m) =>
        m.group === n ? { ...m, group: null } : m,
      ),
    });

  const addBulk = () => {
    const r = parseMemberLines(
      bulk,
      form.members.map((m) => m.name.trim()),
      form.limits.groups,
    );
    const room = form.limits.members - form.members.length;
    const adding = r.members.slice(0, Math.max(0, room));
    // 行頭で指定された組がまだなければ作る
    const groups = [...form.groups];
    for (const m of adding) {
      if (m.group !== null && !groups.some((g) => g.number === m.group))
        groups.push({ number: m.group, start_time: "" });
    }
    groups.sort((a, b) => a.number - b.number);
    if (groups.length > form.limits.groups) {
      setBulkErrors([t("err_limit_groups")]);
      return;
    }
    const errors = r.errors.map((e) =>
      t(`bulkErr_${e.reason}`, { line: e.line, text: e.text }),
    );
    if (r.members.length > adding.length) errors.push(t("err_limit_members"));
    setBulkErrors(errors);
    update({
      groups,
      members: [
        ...form.members,
        ...adding.map((m) => ({ name: m.name, group: m.group })),
      ],
    });
    if (adding.length) toast(t("bulkAdded", { n: adding.length }));
    setBulk("");
  };

  return (
    <section className="card" id="sec-members">
      <div className="row between">
        <h2>{t("membersTitle")}</h2>
        <span className="muted">
          {t("membersCount", {
            n: form.members.length,
            max: form.limits.members,
          })}
        </span>
      </div>

      <h3>{t("groupsTitle")}</h3>
      {form.groups.map((g) => (
        <div key={g.number} className="row gap group-row">
          <strong className="group-no">{t("groupN", { n: g.number })}</strong>
          <label className="inline">
            {t("startTime")}
            <input
              className="short"
              value={g.start_time}
              maxLength={10}
              placeholder="8:00"
              onChange={(e) =>
                update({
                  groups: form.groups.map((x) =>
                    x.number === g.number
                      ? { ...x, start_time: e.target.value }
                      : x,
                  ),
                })
              }
            />
          </label>
          <button
            className="btn small danger"
            onClick={() => removeGroup(g.number)}
          >
            {t("deleteGroup")}
          </button>
        </div>
      ))}
      <button
        className="btn"
        disabled={form.groups.length >= form.limits.groups}
        onClick={addGroup}
      >
        ＋ {t("addGroup")}
      </button>

      <h3>{t("memberName")}</h3>
      <ul className="list member-list">
        {form.members.map((m, i) => (
          <li key={m.id ?? `new-${i}`} className="row gap">
            <input
              value={m.name}
              maxLength={MEMBER_NAME_MAX}
              aria-label={t("memberName")}
              onChange={(e) => setMember(i, { name: e.target.value })}
            />
            <select
              className="group-select"
              value={m.group ?? ""}
              onChange={(e) =>
                setMember(i, {
                  group: e.target.value ? Number(e.target.value) : null,
                })
              }
            >
              <option value="">{t("noGroup")}</option>
              {form.groups.map((g) => (
                <option key={g.number} value={g.number}>
                  {t("groupN", { n: g.number })}
                </option>
              ))}
            </select>
            <button
              className="btn small danger"
              onClick={() => removeMember(i)}
            >
              {t("removeMember")}
            </button>
          </li>
        ))}
      </ul>

      <div className="form bulk-add">
        <label>
          {t("bulkAdd")}
          <textarea
            rows={5}
            value={bulk}
            placeholder={"1 山田\n1 佐藤\n2 鈴木"}
            onChange={(e) => setBulk(e.target.value)}
          />
          <small className="muted">{t("bulkAddHint")}</small>
        </label>
        {bulkErrors.length > 0 && (
          <div className="notice">
            <strong>{t("bulkErrors")}</strong>
            <ul>
              {bulkErrors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </div>
        )}
        <button
          className="btn"
          disabled={!bulk.trim() || form.members.length >= form.limits.members}
          onClick={addBulk}
        >
          {t("bulkAddButton")}
        </button>
      </div>
    </section>
  );
}
