# Project Overview
A Network Intrusion Detection System (NIDS) dashboard and feature extraction tool. It consists of a React-based dashboard for visualizing network security data and a Python script for converting PCAP files into machine-learning-ready features (UNSW-NB15 format).

# Development Commands

## Frontend (React + Vite)
- `npm run dev`: Start development server.
- `npm run build`: Build for production.
- `npm run lint`: Run ESLint.

## Data Processing (Python)
- `python pcap_to_nids_features.py <input.pcap>`: Extract features from a PCAP file to a CSV.
- `python pcap_to_nids_features.py <input.pcap> -o <output.csv>`: Extract features to a specific CSV file.
- `python pcap_to_nids_features.py <input.pcap> --predict <model.pkl>`: Extract features and run predictions using an XGBoost model.

# Tech Stack
- **Frontend:** React 19, Vite, Tailwind CSS, React Router 7.
- **Data Science:** Python (Scapy, Pandas, NumPy, XGBoost).

# Key Files & Directories
- `src/`: Frontend React source code.
- `pcap_to_nids_features.py`: Main Python script for PCAP feature extraction and prediction.
- `xgb_model.pkl`: Pre-trained XGBoost model for NIDS prediction.
- `*.pcapng`: Network capture files used for testing/data.

# Workflow & Conventions
- The frontend is a dashboard for visualizing security metrics.
- The Python script is used to prepare data for the machine learning model.
- Ensure `scapy` is installed for the Python script to work (`pip install scapy`).
