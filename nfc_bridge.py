"""جسر الدخول الموحّد بين EduFlow وصفحات إدارة حضور البطاقات.

EduFlow يصدر JWT ويحفظه المتصفح في localStorage، ولأن صفحات الحضور تُعرض من
الخادم ولا تستطيع إرسال ترويسة Authorization، يضع خادم EduFlow نسخة من نفس
التوكن في كوكي HttpOnly عند دخول المدير، ويتحقق منه هذا الجسر في كل طلب NFC.
"""
import os
from urllib.parse import urlparse

import jwt
from flask import current_app, g, jsonify, redirect, request

COOKIE = "eduflow_token"
_OPEN = {"/nfc", "/nfc/", "/nfc/attendance", "/nfc/api/status", "/nfc/api/events"}
_TEACHER_PATHS = ("/nfc/my-class", "/nfc/api/my/")


def _is_open(path):
    return path in _OPEN or path.startswith("/nfc/nfc-static/")


def _is_teacher_path(path):
    return path == _TEACHER_PATHS[0] or path.startswith(_TEACHER_PATHS[1])


def _same_origin():
    origin = (request.headers.get("Origin") or "").strip()
    if not origin:
        referer = (request.headers.get("Referer") or "").strip()
        if not referer:
            return False
        return urlparse(referer).netloc == request.host
    return urlparse(origin).netloc == request.host


def _deny():
    if request.path.startswith("/nfc/api/"):
        return jsonify(error="سجّل الدخول إلى EduFlow أولاً"), 401
    return redirect("/")


def login_check():
    if _is_open(request.path):
        return None
    token = request.cookies.get(COOKIE)
    data = None
    if token:
        try:
            data = jwt.decode(token, current_app.config["JWT_SECRET"], algorithms=["HS256"])
        except jwt.InvalidTokenError:
            data = None
    if not data:
        return _deny()
    g.nfc_sso_user = data
    role = data.get("role")
    if role in ("admin", "school"):
        if request.method not in ("GET", "HEAD", "OPTIONS") and not _same_origin():
            if request.path.startswith("/nfc/api/"):
                return jsonify(error="طلب غير موثوق"), 403
            return "طلب غير موثوق", 403
        return None
    if role == "teacher" and _is_teacher_path(request.path):
        if request.method not in ("GET", "HEAD", "OPTIONS") and not _same_origin():
            if request.path.startswith("/nfc/api/"):
                return jsonify(error="طلب غير موثوق"), 403
            return "طلب غير موثوق", 403
        return None
    if request.path.startswith("/nfc/api/"):
        return jsonify(error="صلاحية مدير EduFlow مطلوبة"), 403
    return "صلاحية مدير EduFlow مطلوبة", 403


def register_nfc_bridge(app):
    from nfc_attendance import register_nfc

    url = os.getenv("NFC_DATABASE_URL")
    if not url:
        try:
            from database import get_sqlalchemy_url  # core/database.py (Supabase/PostgreSQL)
            url = get_sqlalchemy_url()
        except ImportError:
            url = None
    if not url:  # no PostgreSQL configured: local SQLite file
        here = os.path.dirname(os.path.abspath(__file__))
        db_path = os.path.join(here, "nfc_attendance.db").replace("\\", "/")
        url = "sqlite:///" + db_path
    register_nfc(app, database_url=url, login_check=login_check)
