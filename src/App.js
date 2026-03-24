// src/App.js
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  initClient, testConnection, listAllObjects, uploadObject,
  downloadObject, deleteObject, createFolder, renameObject,
  moveObject, getPresignedUrl,
} from './services/s3Service';
import './App.css';

// ── Helpers ────────────────────────────────────────────────────────────────────
const formatBytes = (b) => {
  if (!b || b === 0) return '0 B';
  const k = 1024, s = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(b) / Math.log(k));
  return `${(b / Math.pow(k, i)).toFixed(2)} ${s[i]}`;
};
const formatDate = (d) => !d ? '—' : new Date(d).toLocaleString('en-US', {
  month: 'short', day: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit',
});

// ── Toast ──────────────────────────────────────────────────────────────────────
let _toastId = 0;
const useToasts = () => {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((msg, type = 'info') => {
    const id = ++_toastId;
    setToasts(p => [...p, { id, msg, type }]);
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 4000);
  }, []);
  return { toasts, push };
};

// ── Modal ──────────────────────────────────────────────────────────────────────
const Modal = ({ title, onClose, children }) => (
  <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
    <div className="modal-box">
      <div className="modal-header">
        <span className="modal-title">{title}</span>
        <button className="icon-btn" onClick={onClose}>✕</button>
      </div>
      {children}
    </div>
  </div>
);

// ── Context Menu ───────────────────────────────────────────────────────────────
const CtxMenu = ({ x, y, item, onClose, onAction }) => {
  useEffect(() => {
    const h = () => onClose();
    window.addEventListener('click', h);
    return () => window.removeEventListener('click', h);
  }, [onClose]);

  const menuItems = item.isFolder
    ? [{ label: 'Rename', action: 'rename' }, { label: 'Delete', action: 'delete', danger: true }]
    : [
      { label: 'Download', action: 'download' },
      { label: 'Copy Presigned URL', action: 'presigned' },
      { label: 'Rename', action: 'rename' },
      { label: 'Move', action: 'move' },
      { sep: true },
      { label: 'Delete', action: 'delete', danger: true },
    ];

  return (
    <div className="ctx-menu" style={{ top: y, left: x }}>
      {menuItems.map((m, i) =>
        m.sep
          ? <div key={i} className="ctx-sep" />
          : <button key={i} className={`ctx-item${m.danger ? ' ctx-danger' : ''}`} onClick={() => { onAction(m.action, item); onClose(); }}>
            {m.label}
          </button>
      )}
    </div>
  );
};

// ── Main App ───────────────────────────────────────────────────────────────────
export default function App() {
  const [connected, setConnected] = useState(false);
  const [config, setConfig] = useState({ endpoint: '', bucketName: '', accessKey: '', secretKey: '', region: 'us-east-1' });
  const [allObjects, setAllObjects] = useState([]);
  const [prefix, setPrefix] = useState('');
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedKeys, setSelectedKeys] = useState(new Set());
  const [modal, setModal] = useState(null);
  const [modalInput, setModalInput] = useState('');
  const [ctxMenu, setCtxMenu] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const { toasts, push: toast } = useToasts();

  // Load saved config on start
  useEffect(() => {
    window.electronAPI?.loadConfig().then(cfg => { if (cfg) setConfig(cfg); });
  }, []);

  const connect = async () => {
    const { endpoint, bucketName, accessKey, secretKey } = config;
    if (!endpoint || !bucketName || !accessKey || !secretKey) {
      toast('Please fill all fields', 'error');
      return;
    }
    setLoading(true);
    try {
      initClient(endpoint, accessKey, secretKey, config.region);
      const ok = await testConnection(bucketName);
      if (ok) {
        setConnected(true);
        window.electronAPI?.saveConfig(config);
        toast('Connected!', 'success');
        await refresh();
      } else {
        toast('Connection failed', 'error');
      }
    } catch (e) {
      toast(`Error: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  const refresh = async () => {
    setLoading(true);
    try {
      const objs = await listAllObjects(config.bucketName, prefix);
      setAllObjects(objs || []);
    } catch (e) {
      toast(`Error: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  const onUpload = async (files) => {
    if (!files.length) return;
    setLoading(true);
    try {
      for (const file of files) {
        const key = prefix + file.name;
        await uploadObject(config.bucketName, key, file);
        setUploadPct(Math.round((Array.from(files).indexOf(file) + 1) / files.length * 100));
      }
      toast('Upload complete', 'success');
      setUploadPct(0);
      await refresh();
    } catch (e) {
      toast(`Upload failed: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  const onAction = async (action, item) => {
    try {
      switch (action) {
        case 'download':
          const data = await downloadObject(config.bucketName, item.Key);
          if (data) {
            await window.electronAPI.saveFile(item.Key.split('/').pop(), data);
            toast('Downloaded', 'success');
          }
          break;
        case 'delete':
          await deleteObject(config.bucketName, item.Key);
          toast('Deleted', 'success');
          await refresh();
          break;
        case 'rename':
          setModal('rename');
          setModalInput(item.Key.split('/').pop());
          break;
        case 'move':
          setModal('move');
          setModalInput(item.Key);
          break;
        case 'presigned':
          const url = await getPresignedUrl(config.bucketName, item.Key);
          if (url) {
            navigator.clipboard.writeText(url);
            toast('Presigned URL copied!', 'success');
          }
          break;
        default: break;
      }
    } catch (e) {
      toast(`Error: ${e.message}`, 'error');
    }
  };

  const filteredObjects = useMemo(() => {
    return allObjects.filter(o => o.Key.includes(search) && o.Key.startsWith(prefix));
  }, [allObjects, search, prefix]);

  return (
    <div className="app">
      <div className="sidebar">
        <h2>S3 Explorer</h2>
        {!connected ? (
          <div className="config-panel">
            <input type="text" placeholder="Endpoint" value={config.endpoint} onChange={e => setConfig({ ...config, endpoint: e.target.value })} />
            <input type="text" placeholder="Bucket" value={config.bucketName} onChange={e => setConfig({ ...config, bucketName: e.target.value })} />
            <input type="text" placeholder="Access Key" value={config.accessKey} onChange={e => setConfig({ ...config, accessKey: e.target.value })} />
            <input type="password" placeholder="Secret Key" value={config.secretKey} onChange={e => setConfig({ ...config, secretKey: e.target.value })} />
            <input type="text" placeholder="Region" value={config.region} onChange={e => setConfig({ ...config, region: e.target.value })} />
            <button onClick={connect} disabled={loading}>Connect</button>
          </div>
        ) : (
          <button onClick={() => { setConnected(false); setAllObjects([]); }} className="btn-logout">Disconnect</button>
        )}
      </div>

      {connected && (
        <div className="main">
          <div className="toolbar">
            <input type="text" placeholder="Search..." value={search} onChange={e => setSearch(e.target.value)} />
            <button onClick={() => setModal('newfolder')}>+ Folder</button>
            <button onClick={refresh} disabled={loading}>Refresh</button>
          </div>

          <div className={`drop-zone${dragOver ? ' active' : ''}`} onDragOver={e => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={e => { e.preventDefault(); setDragOver(false); onUpload(e.dataTransfer.files); }}>
            <div className="drop-text">Drop files here to upload</div>
            {uploadPct > 0 && <div className="progress"><div style={{ width: `${uploadPct}%` }} /></div>}
          </div>

          <div className="objects-list">
            {filteredObjects.map(obj => (
              <div key={obj.Key} className="obj-row" onContextMenu={e => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY, item: obj }); }}>
                <span>{obj.Key.split('/').pop() || obj.Key}</span>
                <span>{formatBytes(obj.Size)}</span>
                <span>{formatDate(obj.LastModified)}</span>
              </div>
            ))}
          </div>

          {ctxMenu && <CtxMenu {...ctxMenu} onClose={() => setCtxMenu(null)} onAction={onAction} />}

          {modal === 'rename' && (
            <Modal title="Rename" onClose={() => setModal(null)}>
              <input type="text" value={modalInput} onChange={e => setModalInput(e.target.value)} />
              <button onClick={async () => { /* rename logic */ setModal(null); }}>Rename</button>
            </Modal>
          )}
        </div>
      )}

      <div className="toasts">
        {toasts.map(t => <div key={t.id} className={`toast toast-${t.type}`}>{t.msg}</div>)}
      </div>
    </div>
  );
}
