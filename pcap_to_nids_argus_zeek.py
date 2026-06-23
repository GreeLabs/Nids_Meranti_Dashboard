#!/usr/bin/env python3
"""
PCAP to NIDS Feature Extractor using Argus or Zeek
==================================================
Mengubah PCAP menjadi 10 fitur model NIDS/XGBoost berbasis UNSW-NB15:

  sbytes, rate, sttl, sload, dload,
  synack, smean, dmean, ct_state_ttl, ct_srv_dst

Mode yang tersedia:
  1. Argus  : paling direkomendasikan, karena flow Argus lebih dekat dengan UNSW-NB15.
  2. Zeek   : cocok untuk conn.log, tetapi TTL biasanya tidak tersedia tanpa script Zeek tambahan.
  3. auto   : coba Argus dulu, kalau gagal coba Zeek.
  4. from-argus-csv : gunakan CSV hasil ra/Argus yang sudah ada.
  5. from-zeek-log  : gunakan conn.log Zeek yang sudah ada.

Contoh pemakaian:
  python pcap_to_nids_argus_zeek.py input.pcap --engine argus -o features.csv
  python pcap_to_nids_argus_zeek.py input.pcap --engine zeek -o features.csv
  python pcap_to_nids_argus_zeek.py conn.log --engine from-zeek-log -o features.csv
  python pcap_to_nids_argus_zeek.py argus_flow.csv --engine from-argus-csv -o features.csv
  python pcap_to_nids_argus_zeek.py input.pcap --engine argus --predict model.pkl

Catatan penting:
  - sttl/dttl tersedia lebih natural dari Argus.
  - Zeek conn.log standar tidak menyimpan TTL, sehingga sttl memakai nilai 0 kecuali kolom TTL tersedia.
  - synack dari Zeek standar tidak tersedia secara langsung, sehingga diisi 0 kecuali ada kolom synack.
"""

import argparse
import json
import os
import pickle
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd

FEATURE_COLS = [
    "sbytes", "rate", "sttl", "sload", "dload",
    "synack", "smean", "dmean", "ct_state_ttl", "ct_srv_dst",
]

LABEL_MAP = {0: "NORMAL", 1: "ATTACK"}


def run_cmd(cmd, cwd=None):
    """Jalankan command shell dengan error message yang rapi."""
    try:
        result = subprocess.run(
            cmd,
            cwd=cwd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            check=True,
        )
        return result.stdout
    except subprocess.CalledProcessError as exc:
        raise RuntimeError(
            f"Command gagal: {' '.join(cmd)}\nSTDOUT:\n{exc.stdout}\nSTDERR:\n{exc.stderr}"
        ) from exc


def first_existing_column(df, candidates, default=None):
    """Ambil nama kolom pertama yang tersedia dari beberapa kemungkinan nama."""
    lower_map = {str(c).lower(): c for c in df.columns}
    for name in candidates:
        if name in df.columns:
            return name
        if name.lower() in lower_map:
            return lower_map[name.lower()]
    return default


def numeric_series(df, candidates, default=0.0):
    col = first_existing_column(df, candidates)
    if col is None:
        return pd.Series(default, index=df.index, dtype="float64")
    return pd.to_numeric(df[col], errors="coerce").fillna(default)


def text_series(df, candidates, default=""):
    col = first_existing_column(df, candidates)
    if col is None:
        return pd.Series(default, index=df.index, dtype="object")
    return df[col].fillna(default).astype(str)


def ttl_to_range(ttl):
    try:
        ttl = float(ttl)
    except Exception:
        ttl = 0
    if ttl <= 0:
        return 0
    if ttl <= 32:
        return 1
    if ttl <= 64:
        return 2
    if ttl <= 128:
        return 3
    return 4


def compute_ct_state_ttl(sttl, dttl):
    """
    Encoding sederhana untuk ct_state_ttl berbasis range TTL.
    Ini bukan replika 100% UNSW, tetapi konsisten untuk inference model lokal.
    """
    return int(ttl_to_range(sttl) * 5 + ttl_to_range(dttl))


def safe_duration(series):
    return pd.to_numeric(series, errors="coerce").fillna(0).clip(lower=1e-6)


def normalize_proto(value):
    value = str(value).strip().lower()
    if value in {"6", "tcp"}:
        return 6
    if value in {"17", "udp"}:
        return 17
    if value in {"1", "icmp"}:
        return 1
    return 0


def add_common_postprocess(df):
    """Pastikan semua fitur ada, urutan benar, dan tipe numerik."""
    for col in FEATURE_COLS:
        if col not in df.columns:
            df[col] = 0
        df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0)

    if "_dst_ip" in df.columns and "_dst_port" in df.columns and "_proto" in df.columns:
        df["ct_srv_dst"] = (
            df.groupby(["_dst_ip", "_dst_port", "_proto"])["_dst_ip"]
            .transform("count")
            .astype(int)
        )
    else:
        df["ct_srv_dst"] = pd.to_numeric(df["ct_srv_dst"], errors="coerce").fillna(0).astype(int)

    df["ct_state_ttl"] = [compute_ct_state_ttl(s, d) for s, d in zip(df["sttl"], df.get("_dttl", 0))]

    return df


# ---------------------------------------------------------------------------
# ARGUS
# ---------------------------------------------------------------------------

def pcap_to_argus_csv(pcap_path, workdir):
    """Jalankan argus + ra, lalu hasilkan CSV flow."""
    if shutil.which("argus") is None or shutil.which("ra") is None:
        raise RuntimeError(
            "Argus/ra tidak ditemukan. Install dulu: sudo apt install argus-client argus-server"
        )

    argus_bin = Path(workdir) / "capture.argus"
    csv_path = Path(workdir) / "argus_flow.csv"

    run_cmd(["argus", "-r", str(pcap_path), "-w", str(argus_bin)])

    # Field Argus dapat sedikit berbeda antar versi. Field ini umum dipakai untuk flow.
    fields = [
        "stime", "dur", "proto", "saddr", "sport", "daddr", "dport", "state",
        "spkts", "dpkts", "sbytes", "dbytes", "sttl", "dttl", "sload", "dload", "rate",
    ]

    stdout = run_cmd([
        "ra", "-r", str(argus_bin), "-c", ",", "-n",
        "-s", *fields,
    ])

    csv_path.write_text(stdout, encoding="utf-8")
    return csv_path


def parse_argus_csv(path):
    """Ubah CSV Argus/ra menjadi fitur model."""
    df_raw = pd.read_csv(path, comment="#")
    df_raw.columns = [str(c).strip() for c in df_raw.columns]

    duration = safe_duration(numeric_series(df_raw, ["Dur", "dur", "duration"]))
    spkts = numeric_series(df_raw, ["SrcPkts", "Spkts", "spkts", "s_pkts", "srcpkts"])
    dpkts = numeric_series(df_raw, ["DstPkts", "Dpkts", "dpkts", "d_pkts", "dstpkts"])
    sbytes = numeric_series(df_raw, ["SrcBytes", "sbytes", "SBytes", "srcbytes"])
    dbytes = numeric_series(df_raw, ["DstBytes", "dbytes", "DBytes", "dstbytes"])
    sttl = numeric_series(df_raw, ["SrcTTL", "sttl", "Sttl", "sTtl"])
    dttl = numeric_series(df_raw, ["DstTTL", "dttl", "Dttl", "dTtl"])

    proto_raw = text_series(df_raw, ["Proto", "proto"])
    proto = proto_raw.map(normalize_proto)

    dst_ip = text_series(df_raw, ["DstAddr", "DAddr", "daddr", "dst_ip", "Id.resp_h"])
    dst_port = text_series(df_raw, ["Dport", "DstPort", "dport", "dst_port", "Id.resp_p"])
    src_ip = text_series(df_raw, ["SrcAddr", "SAddr", "saddr", "src_ip", "Id.orig_h"])
    src_port = text_series(df_raw, ["Sport", "SrcPort", "sport", "src_port", "Id.orig_p"])

    rate_col = first_existing_column(df_raw, ["Rate", "rate"])
    if rate_col:
        rate = pd.to_numeric(df_raw[rate_col], errors="coerce").fillna(0)
    else:
        rate = (spkts + dpkts) / duration

    sload_col = first_existing_column(df_raw, ["SrcLoad", "Sload", "sload"])
    if sload_col:
        sload = pd.to_numeric(df_raw[sload_col], errors="coerce").fillna(0)
    else:
        sload = (sbytes * 8) / duration

    dload_col = first_existing_column(df_raw, ["DstLoad", "Dload", "dload"])
    if dload_col:
        dload = pd.to_numeric(df_raw[dload_col], errors="coerce").fillna(0)
    else:
        dload = (dbytes * 8) / duration

    synack = numeric_series(df_raw, ["SynAck", "synack", "syn_ack"], default=0.0)

    out = pd.DataFrame({
        "_src_ip": src_ip,
        "_dst_ip": dst_ip,
        "_src_port": src_port,
        "_dst_port": dst_port,
        "_proto": proto,
        "_duration": duration,
        "_dttl": dttl,
        "sbytes": sbytes,
        "rate": rate,
        "sttl": sttl,
        "sload": sload,
        "dload": dload,
        "synack": synack,
        "smean": np.where(spkts > 0, sbytes / spkts, 0),
        "dmean": np.where(dpkts > 0, dbytes / dpkts, 0),
        "ct_state_ttl": 0,
        "ct_srv_dst": 0,
    })

    return add_common_postprocess(out)


# ---------------------------------------------------------------------------
# ZEEK
# ---------------------------------------------------------------------------

def pcap_to_zeek_conn_log(pcap_path, workdir):
    """Jalankan Zeek untuk menghasilkan conn.log."""
    if shutil.which("zeek") is None:
        raise RuntimeError("Zeek tidak ditemukan. Install dulu: sudo apt install zeek")

    run_cmd(["zeek", "-r", str(pcap_path)], cwd=workdir)
    conn_log = Path(workdir) / "conn.log"
    if not conn_log.exists():
        raise RuntimeError("Zeek selesai, tetapi conn.log tidak ditemukan.")
    return conn_log


def read_zeek_log(path):
    """Baca Zeek TSV log standar atau JSON log."""
    path = Path(path)
    first = path.read_text(encoding="utf-8", errors="ignore").splitlines()[:5]

    # JSON lines mode, jika user menjalankan Zeek dengan LogAscii::use_json=T
    if first and first[0].strip().startswith("{"):
        rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
        return pd.DataFrame(rows)

    fields = None
    rows = []
    with path.open("r", encoding="utf-8", errors="ignore") as f:
        for line in f:
            line = line.rstrip("\n")
            if not line:
                continue
            if line.startswith("#fields"):
                fields = line.split("\t")[1:]
                continue
            if line.startswith("#"):
                continue
            if fields is None:
                continue
            values = line.split("\t")
            if len(values) < len(fields):
                values += [""] * (len(fields) - len(values))
            rows.append(dict(zip(fields, values)))

    return pd.DataFrame(rows)


def parse_zeek_conn_log(path):
    """Ubah conn.log Zeek menjadi fitur model."""
    df_raw = read_zeek_log(path)
    if df_raw.empty:
        return pd.DataFrame(columns=FEATURE_COLS)

    duration = safe_duration(numeric_series(df_raw, ["duration", "Dur", "dur"]))
    orig_bytes = numeric_series(df_raw, ["orig_ip_bytes", "orig_bytes", "sbytes"])
    resp_bytes = numeric_series(df_raw, ["resp_ip_bytes", "resp_bytes", "dbytes"])
    orig_pkts = numeric_series(df_raw, ["orig_pkts", "spkts"])
    resp_pkts = numeric_series(df_raw, ["resp_pkts", "dpkts"])

    proto_raw = text_series(df_raw, ["proto"])
    proto = proto_raw.map(normalize_proto)

    src_ip = text_series(df_raw, ["id.orig_h", "orig_h", "src_ip"])
    dst_ip = text_series(df_raw, ["id.resp_h", "resp_h", "dst_ip"])
    src_port = text_series(df_raw, ["id.orig_p", "orig_p", "src_port"])
    dst_port = text_series(df_raw, ["id.resp_p", "resp_p", "dst_port"])

    # Zeek conn.log standar tidak punya TTL dan synack.
    sttl = numeric_series(df_raw, ["sttl", "orig_ttl", "ttl_orig"], default=0)
    dttl = numeric_series(df_raw, ["dttl", "resp_ttl", "ttl_resp"], default=0)
    synack = numeric_series(df_raw, ["synack", "syn_ack"], default=0.0)

    out = pd.DataFrame({
        "_src_ip": src_ip,
        "_dst_ip": dst_ip,
        "_src_port": src_port,
        "_dst_port": dst_port,
        "_proto": proto,
        "_duration": duration,
        "_dttl": dttl,
        "sbytes": orig_bytes,
        "rate": (orig_pkts + resp_pkts) / duration,
        "sttl": sttl,
        "sload": (orig_bytes * 8) / duration,
        "dload": (resp_bytes * 8) / duration,
        "synack": synack,
        "smean": np.where(orig_pkts > 0, orig_bytes / orig_pkts, 0),
        "dmean": np.where(resp_pkts > 0, resp_bytes / resp_pkts, 0),
        "ct_state_ttl": 0,
        "ct_srv_dst": 0,
    })

    return add_common_postprocess(out)


# ---------------------------------------------------------------------------
# PREDICTION
# ---------------------------------------------------------------------------

def predict(df, model_path):
    print(f"[*] Memuat model: {model_path}")
    with open(model_path, "rb") as f:
        model = pickle.load(f)

    X = df[FEATURE_COLS].fillna(0)
    preds = model.predict(X)

    df = df.copy()
    df["prediction"] = [LABEL_MAP.get(int(p), str(p)) for p in preds]

    if hasattr(model, "predict_proba"):
        df["attack_probability"] = np.round(model.predict_proba(X)[:, 1], 4)

    total = len(df)
    attacks = int((df["prediction"] == "ATTACK").sum())
    print(f"[*] ATTACK: {attacks}/{total} flow ({attacks / max(total, 1) * 100:.1f}%)")
    return df


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main():
    cli = argparse.ArgumentParser(
        description="Konversi PCAP atau log Argus/Zeek menjadi fitur NIDS XGBoost",
        formatter_class=argparse.RawTextHelpFormatter,
    )
    cli.add_argument("input", help="PCAP, conn.log Zeek, atau CSV Argus")
    cli.add_argument(
        "--engine",
        choices=["auto", "argus", "zeek", "from-argus-csv", "from-zeek-log"],
        default="auto",
        help="Sumber ekstraksi fitur. Default: auto",
    )
    cli.add_argument("-o", "--output", default=None, help="Output CSV")
    cli.add_argument("--predict", default=None, help="Model pickle/XGBoost untuk prediksi langsung")
    cli.add_argument("--no-meta", action="store_true", help="Simpan hanya kolom fitur/prediksi tanpa metadata IP/port")
    args = cli.parse_args()

    input_path = Path(args.input)
    if not input_path.exists():
        print(f"[ERROR] File tidak ditemukan: {input_path}")
        sys.exit(1)

    output_path = args.output or f"{input_path.stem}_features.csv"

    with tempfile.TemporaryDirectory(prefix="nids_argus_zeek_") as tmp:
        tmp_path = Path(tmp)
        engine_used = args.engine

        try:
            if args.engine == "from-argus-csv":
                df = parse_argus_csv(input_path)
            elif args.engine == "from-zeek-log":
                df = parse_zeek_conn_log(input_path)
            elif args.engine == "argus":
                argus_csv = pcap_to_argus_csv(input_path, tmp_path)
                df = parse_argus_csv(argus_csv)
            elif args.engine == "zeek":
                zeek_log = pcap_to_zeek_conn_log(input_path, tmp_path)
                df = parse_zeek_conn_log(zeek_log)
            else:
                try:
                    argus_csv = pcap_to_argus_csv(input_path, tmp_path)
                    df = parse_argus_csv(argus_csv)
                    engine_used = "argus"
                except Exception as argus_error:
                    print(f"[WARN] Argus gagal, mencoba Zeek. Detail: {argus_error}")
                    zeek_log = pcap_to_zeek_conn_log(input_path, tmp_path)
                    df = parse_zeek_conn_log(zeek_log)
                    engine_used = "zeek"
        except Exception as exc:
            print(f"[ERROR] Ekstraksi gagal:\n{exc}")
            sys.exit(1)

    if df.empty:
        print("[ERROR] Tidak ada flow yang berhasil diekstrak.")
        sys.exit(1)

    if args.predict:
        df = predict(df, args.predict)

    if args.no_meta:
        keep = FEATURE_COLS + [c for c in ["prediction", "attack_probability"] if c in df.columns]
        save_df = df[keep]
    else:
        meta_cols = [c for c in df.columns if c.startswith("_")]
        other_cols = [c for c in df.columns if c not in meta_cols + FEATURE_COLS]
        save_df = df[meta_cols + FEATURE_COLS + other_cols]

    save_df.to_csv(output_path, index=False)

    print(f"[✓] Engine digunakan : {engine_used}")
    print(f"[✓] Total flow       : {len(save_df)}")
    print(f"[✓] Output disimpan : {output_path}")
    print("\nPreview fitur:")
    pd.set_option("display.max_columns", 30)
    pd.set_option("display.width", 180)
    print(save_df[FEATURE_COLS].head().to_string(index=False))

    if engine_used == "zeek":
        print("\n[INFO] Zeek conn.log standar biasanya tidak punya TTL dan synack.")
        print("       Jadi sttl, ct_state_ttl, dan synack bisa bernilai 0 kecuali kamu menambahkan log TTL/synack sendiri.")


if __name__ == "__main__":
    main()
