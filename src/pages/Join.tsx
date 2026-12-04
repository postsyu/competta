import { useEffect, useState } from 'react';
import { ApiError, clearMemberSession, getMemberSession, rpc, saveMemberSession } from '../api';
import { ErrorBox, Loading, Page } from '../components';
import { t } from '../i18n';
import { navigate } from '../router';
import type { JoinInfo, JoinMember } from '../types';

type JoinFail = 'wrong' | 'locked' | 'blocked' | 'member_not_found';

/** 参加画面（招待URL /j/:token）。F-18〜F-23 */
export default function Join({ token }: { token: string }) {
  const [info, setInfo] = useState<JoinInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [members, setMembers] = useState<JoinMember[] | null>(null);
  const [fail, setFail] = useState<JoinFail | null>(null);
  const [busy, setBusy] = useState(false);
  const [rejoin, setRejoin] = useState(false);

  useEffect(() => {
    rpc<JoinInfo>('api_join_info', { p_invite: token }).then(
      (i) => {
        setInfo(i);
        if (i.members) setMembers(i.members);
      },
      (e) => setError(e instanceof ApiError ? e.code : 'unknown'),
    );
  }, [token]);

  const current = info ? getMemberSession(info.compe.id) : null;

  const checkPassword = async () => {
    setBusy(true);
    setFail(null);
    try {
      const r = await rpc<{ ok: boolean; error?: JoinFail; members?: JoinMember[] }>('api_join_members', {
        p_invite: token,
        p_password: password.trim(),
      });
      if (r.ok) setMembers(r.members ?? []);
      else setFail(r.error ?? 'wrong');
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'unknown');
    } finally {
      setBusy(false);
    }
  };

  const join = async (m: JoinMember) => {
    if (!info) return;
    setBusy(true);
    setFail(null);
    try {
      const r = await rpc<{ ok: boolean; error?: JoinFail; token?: string; compe_id?: string; member?: { id: string; name: string } }>(
        'api_join',
        { p_invite: token, p_password: info.join_mode === 'password' ? password.trim() : null, p_member_id: m.id },
      );
      if (!r.ok || !r.token || !r.member) {
        setFail(r.error ?? 'member_not_found');
        return;
      }
      saveMemberSession(info.compe.id, { token: r.token, memberId: r.member.id, name: r.member.name });
      navigate(`/c/${info.compe.id}`, { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'unknown');
    } finally {
      setBusy(false);
    }
  };

  // 組ごとにまとめて表示する
  const grouped = (members ?? []).reduce<Map<number | null, JoinMember[]>>((acc, m) => {
    acc.set(m.group, [...(acc.get(m.group) ?? []), m]);
    return acc;
  }, new Map());
  const groupKeys = [...grouped.keys()].sort((a, b) => (a ?? 999) - (b ?? 999));
  // 長い名前があるときは1列に並べる（2列だと1行8〜9文字しか入らないため）
  const longNames = (members ?? []).some((m) => [...m.name].length > 8);

  return (
    <Page help="manual#join" title={t('joinTitle')}>
      {error && <ErrorBox code={error} />}
      {!info && !error && <Loading />}
      {info && (
        <>
          <section className="card center-text">
            <h2>{info.compe.name}</h2>
            <p className="muted">
              {info.compe.event_date} {info.compe.course}
            </p>
          </section>

          {current && !rejoin ? (
            <section className="card form">
              <p>{t('joinedAs', { name: current.name })}</p>
              <button className="btn primary big" onClick={() => navigate(`/c/${info.compe.id}`)}>
                {t('joinGoInput')}
              </button>
              <button
                className="btn"
                onClick={() => {
                  clearMemberSession(info.compe.id);
                  setRejoin(true);
                }}
              >
                {t('joinOtherName')}
              </button>
            </section>
          ) : !members ? (
            <section className="card form">
              <label>
                {t('joinEnterPassword')}
                <input
                  value={password}
                  maxLength={20}
                  autoComplete="off"
                  inputMode="numeric"
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && password.trim() && checkPassword()}
                />
              </label>
              {fail && <p className="error-box">{t(`joinErr_${fail}`)}</p>}
              <button className="btn primary big" disabled={busy || !password.trim()} onClick={checkPassword}>
                {t('joinNext')}
              </button>
            </section>
          ) : (
            <section className="card">
              <h2>{t('joinChooseName')}</h2>
              {fail && <p className="error-box">{t(`joinErr_${fail}`)}</p>}
              {members.length === 0 && <p className="muted">{t('joinNoMembers')}</p>}
              {groupKeys.map((g) => (
                <div key={g ?? 'none'} className="join-group">
                  <h3>{g === null ? t('noGroup') : t('groupN', { n: g })}</h3>
                  <div className={`join-names${longNames ? ' single' : ''}`}>
                    {grouped.get(g)!.map((m) => (
                      <button key={m.id} className="btn big" disabled={busy} onClick={() => join(m)}>
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </Page>
  );
}
