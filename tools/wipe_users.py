"""Разовая чистка БД: удалить всех пользователей, кроме системных.

Запуск:  python tools/wipe_users.py [--dry-run] [--keep-files]

По умолчанию вместе с аккаунтами удаляются их медиафайлы из
static/uploads (аватар, баннер, обои, фото/видео/файлы сообщений,
истории, стикеры, музыка). Файл удаляется, только если после чистки БД
на него больше никто не ссылается (пересланные сообщения не пострадают).
--keep-files оставляет файлы на диске.

Защищённые (их не трогаем НИКОГДА):
  - все аккаунты с is_system = 1 (системный чат @sputnik);
  - аккаунты из PROTECTED_USERS в .env (по id или @username);
  - если не задано — @sputnik и @admin.
"""
import os
import re
import sqlite3
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from config import env  # noqa: E402

DB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'sputnik.db')

# Таблица -> колонки со ссылкой на users.id
USER_COLUMNS = (
    'user_id', 'user1_id', 'user2_id', 'sender_id', 'author_id', 'contact_id',
    'blocked_user_id', 'blocked_by', 'subscriber_id', 'member_id', 'admin_id',
    'owner_id', 'from_user_id', 'to_user_id', 'inviter_id', 'created_by',
    'master_user_id', 'target_id', 'performer_id', 'actor_id', 'moderator_id',
    'follower_id', 'following_id', 'owner_user_id', 'creator_id', 'linked_user_id',
    'pinned_by', 'muted_by', 'banned_by', 'other_user_id',
)

# Таблицы, где колонка — просто текст (логин/имя), а не id
TEXT_COLUMNS = {'messages': ('forwarded_from_username',)}


def protected_spec():
    raw = env('PROTECTED_USERS', '@sputnik,@admin')
    out = set()
    for part in re.split(r'[,\s;]+', raw or ''):
        part = part.strip().lstrip('@').lower()
        if part:
            out.add(part)
    return out or {'sputnik'}


def protected_ids(conn):
    """id пользователей, которых нельзя удалять."""
    spec = protected_spec()
    ids = set()
    for row in conn.execute('SELECT id, username, is_system FROM users'):
        uid, uname, is_sys = row[0], (row[1] or '').lower(), row[2]
        if is_sys or uname in spec or str(uid) in spec:
            ids.add(uid)
    return ids


# ---------- ОЧИСТКА МЕДИАФАЙЛОВ ----------
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UPLOADS = os.path.join(ROOT, 'static', 'uploads')

# (таблица, колонка-владелец, колонка с путём)
FILE_SOURCES = (
    ('users', 'id', 'avatar'),
    ('users', 'id', 'banner_image'),
    ('users', 'id', 'wallpaper_image'),
    ('messages', 'sender_id', 'file_path'),
    ('stories', 'user_id', 'file_path'),
    ('stories', 'user_id', 'music'),
    ('stickers', 'user_id', 'file_path'),
    ('favorites', 'user_id', 'file_path'),
    ('user_playlist', 'user_id', 'file_path'),
    ('scheduled_messages', 'sender_id', 'file_path'),
    ('groups', 'owner_id', 'avatar'),
    ('channels', 'owner_id', 'avatar'),
)


def _columns(cur, table):
    try:
        return {r[1] for r in cur.execute('PRAGMA table_info(%s)' % table)}
    except sqlite3.Error:
        return set()


def collect_file_paths(cur, user_ids=None):
    """Пути к файлам из БД. user_ids=None — вообще все ссылки в базе."""
    found = set()
    for table, user_col, path_col in FILE_SOURCES:
        cols = _columns(cur, table)
        if not cols or path_col not in cols or user_col not in cols:
            continue
        sql = 'SELECT %s FROM %s WHERE %s IS NOT NULL AND %s != \'\'' % (
            path_col, table, path_col, path_col)
        params = ()
        if user_ids is not None:
            marks = ','.join('?' * len(user_ids))
            sql += ' AND %s IN (%s)' % (user_col, marks)
            params = tuple(user_ids)
        for row in cur.execute(sql, params):
            if row[0]:
                found.add(str(row[0]))
    return found


def resolve_upload_path(value):
    """Путь из БД -> абсолютный путь внутри static/uploads (или None)."""
    v = str(value or '').strip().replace('\\', '/').lstrip('/')
    if not v:
        return None
    if v.startswith('static/'):
        full = os.path.join(ROOT, *v.split('/'))
    elif v.startswith('uploads/'):
        full = os.path.join(ROOT, 'static', *v.split('/'))
    else:
        full = os.path.join(UPLOADS, *v.split('/'))
    full = os.path.normpath(full)
    if not full.startswith(os.path.normpath(UPLOADS) + os.sep):
        return None
    return full


def remove_unreferenced_files(candidates, still_referenced, dry=False):
    """Удаляет файлы-кандидаты, на которые больше никто не ссылается."""
    doomed = []
    for path in sorted(set(candidates) - set(still_referenced)):
        full = resolve_upload_path(path)
        if full and os.path.isfile(full):
            doomed.append(full)
    if dry:
        print('Будет удалено медиафайлов: %d' % len(doomed))
        return 0
    removed = 0
    for full in doomed:
        try:
            os.remove(full)
            removed += 1
        except OSError as e:
            print('  не удалось удалить %s: %s' % (full, e))
    # пустые каталоги после чистки
    for root_dir, dirs, files in os.walk(UPLOADS, topdown=False):
        if root_dir == UPLOADS:
            continue
        if not dirs and not files:
            try:
                os.rmdir(root_dir)
            except OSError:
                pass
    print('Удалено медиафайлов: %d' % removed)
    return removed


def main(dry=False, keep_files=False):
    conn = sqlite3.connect(DB)
    conn.execute('PRAGMA foreign_keys = OFF')
    cur = conn.cursor()
    keep = protected_ids(conn)
    print('Защищённые (остаются):', sorted(keep) or '—')

    doomed = [r[0] for r in cur.execute(
        'SELECT id FROM users WHERE is_system = 0 AND id NOT IN (%s) ORDER BY id'
        % ','.join('?' * len(keep)), tuple(sorted(keep)))]
    if not doomed:
        print('Удалять нечего: кроме защищённых аккаунтов никого нет.')
        conn.close()
        return
    print('Удаляем:', ', '.join(
        '%s(id=%s)' % (u, i) for i, u in cur.execute(
            'SELECT id, username FROM users WHERE is_system = 0 '
            'AND id NOT IN (%s) ORDER BY id' % ','.join('?' * len(keep)),
            tuple(sorted(keep)))))

    marks = ','.join('?' * len(doomed))
    tables = [r[0] for r in cur.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
    plan = []
    for t in sorted(tables):
        if t == 'users':
            continue
        cols = [r[1] for r in cur.execute('PRAGMA table_info(%s)' % t)]
        targets = [c for c in cols if c in USER_COLUMNS]
        if not targets:
            continue
        for col in targets:
            n = cur.execute('SELECT COUNT(*) FROM %s WHERE %s IN (%s)'
                            % (t, col, marks), doomed).fetchone()[0]
            if n:
                plan.append((t, col, n))
    for t, col, n in plan:
        print('  %-24s %-22s %d' % (t, col, n))

    # Файлы, принадлежащие удаляемым аккаунтам (собираем ДО удаления строк)
    candidates = set() if keep_files else collect_file_paths(cur, doomed)

    if dry and not keep_files:
        existing = [p for p in candidates
                    if resolve_upload_path(p) and os.path.isfile(resolve_upload_path(p))]
        print('Потенциально медиафайлов к удалению: %d (общие с другими аккаунтами останутся)' % len(existing))

    if dry:
        print('\nЭто был --dry-run, ничего не удалено.')
        conn.close()
        return

    for t, col, _ in plan:
        cur.execute('DELETE FROM %s WHERE %s IN (%s)' % (t, col, marks), doomed)
    cur.execute('DELETE FROM users WHERE id IN (%s)' % marks, doomed)
    # Имя/логин в текстовых полях тоже подчищаем
    cur.execute("UPDATE messages SET forwarded_from_username = 'Удалённый аккаунт' "
                "WHERE sender_id IN (%s)" % marks, doomed)
    # Новые пользователи не должны ловить id системного аккаунта
    cur.execute("UPDATE sqlite_sequence SET seq = (SELECT MAX(id) FROM users) "
                "WHERE name = 'users'")

    conn.commit()

    # После удаления записей чистим файлы, на которые больше никто не ссылается
    if not keep_files:
        still_referenced = collect_file_paths(cur)
        remove_unreferenced_files(candidates, still_referenced)

    left = list(cur.execute('SELECT id, username, is_system FROM users ORDER BY id'))
    print('\nОсталось в users:', left)
    for t in sorted(tables):
        try:
            n = cur.execute('SELECT COUNT(*) FROM %s' % t).fetchone()[0]
        except sqlite3.Error:
            continue
        if n and t in {p[0] for p in plan}:
            print('  %-24s осталось строк: %d' % (t, n))
    conn.close()
    print('\nГотово. Бэкап: backup_sputnik_20260928_before_wipe.db')


if __name__ == '__main__':
    main(dry='--dry-run' in sys.argv, keep_files='--keep-files' in sys.argv)
