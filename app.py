"""Streamlit entry point. Only Supabase public client settings go to the browser."""
import os
import base64
import json
from pathlib import Path

import streamlit as st
import streamlit.components.v1 as components

ROOT = Path(__file__).resolve().parent
st.set_page_config(page_title="Dabba Bole Joy · Powai", page_icon=str(ROOT / "frontend/assets/logo.webp"), layout="wide", initial_sidebar_state="collapsed")

def setting(name):
    if name in os.environ:
        return os.environ[name].strip()
    try:
        return str(st.secrets.get(name, "")).strip()
    except FileNotFoundError:
        return ""

url = setting("SUPABASE_URL").rstrip("/")
key = setting("SUPABASE_PUBLISHABLE_KEY")

def client_key(value):
    if value.startswith("sb_publishable_"):
        return True
    try:
        part = value.split(".")[1]
        return json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))["role"] == "anon"
    except (IndexError, ValueError, KeyError, TypeError):
        return False

if (url or key) and not (url.startswith("https://") and client_key(key)):
    st.error("Configure a Supabase HTTPS project URL and a publishable or legacy anon key in the app secrets.")
    st.stop()
st.markdown("<style>[data-testid='stHeader'],[data-testid='stToolbar'],#MainMenu,footer{display:none}.stMainBlockContainer,.block-container{padding:0!important;max-width:100%!important}iframe{border:0;display:block;width:100%}.stApp{background:#fbf8f0}</style>", unsafe_allow_html=True)
shop = components.declare_component("joy_lunch_shop", path=str(ROOT / "frontend"))
shop(project_url=url, publishable_key=key, key="joy-shop", default=None)
