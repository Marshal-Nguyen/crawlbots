'use client';

import React, { useState, useEffect } from 'react';
import { apiErrorMessage } from '@crh/shared';
import { KeyRound, ShieldCheck, Users, UserPlus, Trash2, Lock } from 'lucide-react';

const jsonRequest = async (url: string, method: string, body: unknown) => {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(apiErrorMessage(result.error));
  return result;
};

export function WorkspaceAccessPanel({
  workspaceId,
  isAdmin,
}: {
  workspaceId: string;
  isAdmin: boolean;
}) {
  const [token, setToken] = useState('');
  const [message, setMessage] = useState('');
  const [members, setMembers] = useState<Array<{ id: string; name: string; email: string; role: string }>>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [role, setRole] = useState('researcher');
  const [busy, setBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState('');

  async function load() {
    if (!isAdmin) {
      setMembers([]);
      setLoadingMembers(false);
      return;
    }
    setLoadingMembers(true);
    try {
      const r = await fetch(`/api/auth/members?workspaceId=${encodeURIComponent(workspaceId)}`);
      if (r.ok) setMembers((await r.json()).data);
    } finally {
      setLoadingMembers(false);
    }
  }

  useEffect(() => {
    void load();
    setToken('');
  }, [workspaceId, isAdmin]);

  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    const form = event.currentTarget;
    const fields = new FormData(form);
    try {
      await jsonRequest('/api/auth/members', 'POST', {
        workspaceId,
        email: fields.get('email'),
        name: fields.get('name'),
        password: fields.get('password'),
        role,
      });
      form.reset();
      setMessage('Đã cập nhật quyền truy cập.');
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Không thể lưu.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(member: { id: string; name: string }) {
    if (!window.confirm(`Gỡ ${member.name} khỏi workspace này? Người này sẽ mất quyền truy cập ngay.`)) return;
    setMessage('');
    try {
      await jsonRequest('/api/auth/members', 'DELETE', { workspaceId, userId: member.id });
      setMessage(`Đã gỡ ${member.name}.`);
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Không thể gỡ thành viên.');
    }
  }

  async function changePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordMessage('');
    const form = event.currentTarget;
    const fields = new FormData(form);
    if (fields.get('newPassword') !== fields.get('confirmPassword')) {
      return setPasswordMessage('Hai lần nhập mật khẩu mới không khớp.');
    }
    try {
      await jsonRequest('/api/auth/password', 'POST', {
        currentPassword: fields.get('currentPassword'),
        newPassword: fields.get('newPassword'),
      });
      form.reset();
      setPasswordMessage('Đã đổi mật khẩu. Các phiên đăng nhập khác đã bị đăng xuất.');
    } catch (e) {
      setPasswordMessage(e instanceof Error ? e.message : 'Không thể đổi mật khẩu.');
    }
  }

  async function generate() {
    setMessage('');
    try {
      setToken((await jsonRequest('/api/auth/extension-token', 'POST', {})).data.token);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Không tạo được token.');
    }
  }

  async function revoke() {
    await fetch('/api/auth/extension-token', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    setToken('');
    setMessage('Đã thu hồi token extension.');
  }

  return (
    <section className="crh-card p-6 space-y-8">
      {/* Chrome Extension Token Section */}
      <div>
        <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
          <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200/80 text-teal-700 flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" aria-hidden />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Tài khoản &amp; Chrome Extension</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Token extension có hạn 24 giờ. Chỉ dán vào extension đã cài từ bản build của công ty.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2.5">
          <button onClick={generate} className="crh-btn-primary px-4 py-2 text-xs">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden />
            Tạo token extension
          </button>
          <button onClick={revoke} className="crh-btn-secondary px-4 py-2 text-xs">
            Thu hồi token
          </button>
        </div>

        {token && (
          <div className="mt-4 p-4 rounded-xl bg-slate-900 text-slate-100 border border-slate-800">
            <label htmlFor="extension-token" className="text-[11px] font-semibold text-teal-300 block mb-1.5">
              Token chỉ hiển thị trong phiên này (bấm vào ô để chọn toàn bộ)
            </label>
            <input
              id="extension-token"
              readOnly
              value={token}
              onFocus={(e) => e.target.select()}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-teal-200 focus:outline-none focus:border-teal-400"
            />
          </div>
        )}

        {message && (
          <p
            role="status"
            className="mt-3 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs font-medium text-slate-700"
          >
            {message}
          </p>
        )}
      </div>

      {/* Password Change Section */}
      <form onSubmit={changePassword} className="pt-6 border-t border-slate-100 grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-3 flex items-center gap-2">
          <Lock className="w-4 h-4 text-teal-600" aria-hidden />
          <h3 className="text-sm font-bold text-slate-900">Đổi mật khẩu</h3>
        </div>
        <label className="text-xs font-semibold text-slate-700">
          Mật khẩu hiện tại
          <input
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
            className="crh-input mt-1.5 w-full"
          />
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Mật khẩu mới (tối thiểu 12 ký tự)
          <input
            name="newPassword"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={256}
            required
            className="crh-input mt-1.5 w-full"
          />
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Nhập lại mật khẩu mới
          <input
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={256}
            required
            className="crh-input mt-1.5 w-full"
          />
        </label>
        <div className="sm:col-span-3 flex flex-wrap items-center gap-3">
          <button className="crh-btn-secondary border-teal-600/40 text-teal-800 hover:bg-teal-50 px-4 py-2 text-xs">
            Đổi mật khẩu
          </button>
          {passwordMessage && (
            <span role="status" className="text-xs font-medium text-slate-700">
              {passwordMessage}
            </span>
          )}
        </div>
      </form>

      {/* Admin Workspace Members */}
      {isAdmin && (
        <div className="pt-6 border-t border-slate-100 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-teal-600" aria-hidden />
              <h3 className="text-sm font-bold text-slate-900">Thành viên workspace</h3>
            </div>
            <span className="font-mono text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
              {loadingMembers ? 'Đang tải...' : `${members.length} thành viên`}
            </span>
          </div>

          {members.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden">
              {members.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 bg-white hover:bg-slate-50/70 text-xs transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-7 h-7 rounded-full bg-slate-900 text-teal-300 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                      {m.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <span className="font-bold text-slate-900">{m.name}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="font-mono text-slate-500">{m.email}</span>
                      <span className="ml-2 inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-200/70">
                        {m.role === 'admin' ? 'Quản trị' : m.role === 'viewer' ? 'Chỉ xem' : 'Nghiên cứu'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => remove(m)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 shrink-0 transition-colors"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden />
                    Gỡ
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form
            onSubmit={add}
            className="p-5 rounded-2xl bg-slate-50/80 border border-slate-200/80 grid gap-4 sm:grid-cols-2"
          >
            <label className="text-xs font-semibold text-slate-700">
              Email
              <input name="email" type="email" required className="crh-input mt-1.5 w-full bg-white" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Họ tên
              <input name="name" required className="crh-input mt-1.5 w-full bg-white" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Mật khẩu cho tài khoản mới
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={256}
                required
                className="crh-input mt-1.5 w-full bg-white"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Vai trò
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="crh-select mt-1.5 w-full"
              >
                <option value="viewer">Chỉ xem</option>
                <option value="researcher">Nghiên cứu</option>
                <option value="admin">Quản trị workspace</option>
              </select>
            </label>
            <div className="sm:col-span-2 flex justify-end">
              <button disabled={busy} className="crh-btn-primary px-4 py-2 text-xs">
                <UserPlus className="w-3.5 h-3.5" aria-hidden />
                Thêm / cập nhật thành viên
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
