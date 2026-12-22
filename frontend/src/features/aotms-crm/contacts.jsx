"use client";
import React, { useState, useEffect, useRef } from 'react';
import { 
  BookUser, 
  Plus, 
  Search, 
  RotateCw, 
  Trash2, 
  Phone, 
  Mail, 
  X, 
  CheckCircle2, 
  AlertCircle, 
  Upload, 
  FileSpreadsheet, 
  User,
  Check,
  Activity,
  Tag,
  Download,
  HelpCircle,
  ChevronLeft,
  ChevronRight,
  Pencil
} from 'lucide-react';
import { MessageCircle as WhatsApp, LoaderCircle as AotmsSpinner } from 'lucide-react';
import { CRM_API_URL, storedCrmToken } from '@/lib/auth/crm-staff';
import ContactsTour from '../contacts/contacts-tour';
import {
  parseCsv,
  normalizePhoneInput,
  validatePhone,
  validateEmail,
  parseContactRows,
  filterContacts,
  toCsv,
  toggleSelection,
  setPageSelected,
  pruneSelection,
  isAllSelected,
  isSomeSelected,
} from '../contacts/contacts-logic';

const TOUR_SEEN_KEY = 'aotms_contacts_tour_seen_v1';


export default function Contacts() {
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIdentity, setSelectedIdentity] = useState('');
  const [campaignData, setCampaignData] = useState(null);

  // Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [showUploadExcelModal, setShowUploadExcelModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingContact, setEditingContact] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState(null);

  // Bulk selection (saved directory only) & guided tour
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const selectAllRef = useRef(null);

  // Form State (All Required Fields)
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    identity: 'Client'
  });

  const [editFormData, setEditFormData] = useState({
    name: '',
    phone: '',
    email: '',
    identity: 'General',
    segment: 'New'
  });

  const [phoneError, setPhoneError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [editPhoneError, setEditPhoneError] = useState('');
  const [editEmailError, setEditEmailError] = useState('');

  const handleOpenEditModal = (contact) => {
    setEditingContact(contact);
    setEditFormData({
      name: contact.name || '',
      phone: contact.phone || '',
      email: contact.email || '',
      identity: contact.identity || 'General',
      segment: contact.segment || 'New'
    });
    setPhoneError('');
    setEmailError('');
    setEditPhoneError('');
    setEditEmailError('');
    setShowEditModal(true);
  };

  const handleUpdateContactSubmit = async (e) => {
    e.preventDefault();
    if (!editingContact) return;

    const phone = normalizePhoneInput(editFormData.phone);
    const phoneMsg = validatePhone(phone);
    if (phoneMsg) {
      setEditPhoneError(phoneMsg);
      showToastMsg(phoneMsg, "error");
      return;
    }
    const email = editFormData.email.trim();
    const emailMsg = email ? validateEmail(email) : '';
    if (emailMsg) {
      setEditEmailError(emailMsg);
      showToastMsg(emailMsg, "error");
      return;
    }

    setSubmitting(true);
    try {
      const token = storedCrmToken();
      const res = await fetch(`${CRM_API_URL}/contacts/${editingContact._id || editingContact.id}`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` })
        },
        body: JSON.stringify({
          name: editFormData.name.trim(),
          phone,
          email,
          identity: editFormData.identity.trim(),
          segment: editFormData.segment
        })
      });

      const result = await res.json();
      if (res.ok && result.success) {
        showToastMsg(`Contact '${editFormData.name}' updated successfully!`, "success");
        setShowEditModal(false);
        setEditingContact(null);
        await fetchContacts();
      } else {
        throw new Error(result.message || "Failed to update contact.");
      }
    } catch (err) {
      showToastMsg(err.message || "Error updating contact.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  // Excel Upload State
  const [uploadName, setUploadName] = useState('');
  const [excelPreviewData, setExcelPreviewData] = useState([]);
  const [excelFileName, setExcelFileName] = useState('');
  const [importingExcel, setImportingExcel] = useState(false);

  const fileInputRef = useRef(null);

  const showToastMsg = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 5000);
  };

  const fetchContacts = async (directory = selectedIdentity === null) => {
    setRefreshing(true);
    try {
      const token = storedCrmToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const [res, campaignRes] = await Promise.all([
        directory ? fetch(`${CRM_API_URL}/contacts`, { headers }) : null,
        fetch(`${CRM_API_URL}/contacts/meta-audience`, { headers }).catch(() => null),
      ]);
      setCampaignData(campaignRes?.ok ? await campaignRes.json() : null);
      if (!res) { setContacts([]); return; }
      const data = await res.json();
      if (res.ok && data && data.success && Array.isArray(data.contacts)) {
        const mapped = data.contacts.map((c, index) => ({
          ...c,
          id: String(c._id || c.id || c.phone || `contact_${index}`)
        }));
        setContacts(mapped);
        setSelectedIds((prev) => {
          const next = pruneSelection(prev, mapped.map((contact) => contact.id));
          return next.size === prev.size ? prev : next;
        });
      } else {
        setContacts([]);
        setSelectedIds((prev) => (prev.size ? new Set() : prev));
      }
    } catch (err) {
      console.error("Failed to fetch contacts:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchContacts();
  }, []);

  // First visit: open the guided tour once the initial load settles.
  useEffect(() => {
    if (loading) return undefined;
    try {
      if (window.localStorage.getItem(TOUR_SEEN_KEY)) return undefined;
    } catch {
      return undefined;
    }
    const timer = setTimeout(() => setTourOpen(true), 350);
    return () => clearTimeout(timer);
  }, [loading]);

  const closeTour = () => {
    setTourOpen(false);
    try {
      window.localStorage.setItem(TOUR_SEEN_KEY, '1');
    } catch {
      // Storage can be off (private mode); the tour still closes for this visit.
    }
  };

  // ---------------------------------------------------------------------------
  // STRICT 10-DIGIT MOBILE & EMAIL VALIDATION
  // ---------------------------------------------------------------------------
  const handlePhoneChange = (e) => {
    const clean10 = normalizePhoneInput(e.target.value);
    setFormData(prev => ({ ...prev, phone: clean10 }));
    setPhoneError(validatePhone(clean10));
  };

  const handleEmailChange = (e) => {
    const val = e.target.value;
    setFormData(prev => ({ ...prev, email: val }));
    setEmailError(validateEmail(val));
  };

  // ---------------------------------------------------------------------------
  // EXCEL / CSV TEMPLATE DOWNLOAD & PARSER
  // ---------------------------------------------------------------------------
  const handleDownloadTemplate = () => {
    const csvContent = "First name,Phone,Email,Identity\n";

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'contacts_upload_template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToastMsg("Downloaded contact sheet template (First name, Phone, Email, Identity)!", "success");
  };

  const handleExcelFileUploaded = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) return showToastMsg("Choose a CSV file.", "error");

    setExcelPreviewData([]);
    setExcelFileName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      const buffer = event.target?.result;
      if (buffer) {
        parseExcelOrCSVBuffer(buffer, file.name);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const parseExcelOrCSVBuffer = (buffer, fileName = '') => {
    try {
      const rawRows = parseCsv(new TextDecoder().decode(buffer));

      if (!rawRows || rawRows.length === 0) {
        showToastMsg("The uploaded file is empty or has no data.", "error");
        return;
      }

      const parsed = parseContactRows(rawRows);

      if (parsed.length === 0) {
        showToastMsg("No valid contact rows could be parsed from the file.", "error");
        return;
      }

      setExcelPreviewData(parsed);
      showToastMsg(`Parsed ${parsed.length} contacts successfully from ${fileName || 'file'}!`, "success");
    } catch (err) {
      console.error('Excel parse error:', err);
      showToastMsg("Failed to parse file. Please upload a valid .csv file.", "error");
    }
  };

  const handleBulkImportSubmit = async () => {
    if (excelPreviewData.length === 0) {
      showToastMsg("No valid contacts found in the preview data.", "error");
      return;
    }

    setImportingExcel(true);
    try {
      const token = storedCrmToken();
      const res = await fetch(`${CRM_API_URL}/contacts/meta-audience/upload`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` })
        },
        body: JSON.stringify({ rows: excelPreviewData, name: uploadName.trim(), fileName: excelFileName })
      });

      const result = await res.json();
      if (res.ok && result.success) {
        showToastMsg(result.message || `Imported contacts successfully!`, "success");
        setShowUploadExcelModal(false);
        setExcelPreviewData([]);
        setExcelFileName('');
        setUploadName('');
        setSelectedIdentity(result.campaignKey);
        setSelectedIds(new Set());
        setSearchQuery('');
        setCurrentPage(1);
        await fetchContacts();
      } else {
        throw new Error(result.message || result.detail || "Failed to import campaign.");
      }
    } catch (err) {
      showToastMsg(err.message || "Error importing contacts.", "error");
    } finally {
      setImportingExcel(false);
    }
  };

  // ---------------------------------------------------------------------------
  // CREATE CONTACT SUBMIT
  // ---------------------------------------------------------------------------
  const handleSubmitContact = async (e) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.phone || !formData.email.trim() || !formData.identity.trim()) {
      showToastMsg("All fields marked with * are required.", "error");
      return;
    }

    if (phoneError || emailError) {
      showToastMsg("Please fix validation errors before saving.", "error");
      return;
    }

    setSubmitting(true);
    try {
      const token = storedCrmToken();
      const res = await fetch(`${CRM_API_URL}/contacts`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` })
        },
        body: JSON.stringify({
          name: formData.name.trim(),
          phone: formData.phone,
          email: formData.email.trim(),
          identity: formData.identity.trim(),
          source: 'manual'
        })
      });

      const result = await res.json();
      if (res.ok && result.success) {
        showToastMsg(result.message || `Contact '${formData.name}' created in MongoDB!`, "success");
        setShowAddModal(false);
        setFormData({ name: '', phone: '', email: '', identity: 'Client' });
        await fetchContacts();
      } else {
        throw new Error(result.message || "Failed to create contact.");
      }
    } catch (err) {
      showToastMsg(err.message || "Error creating contact in database.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  function handleDeleteContact(id, name) {
    if (window.confirm("Delete contact " + name + "?")) executeDeleteContact(id, name);
  }
  const executeDeleteContact = async (contactId, contactName) => {
    try {
      const token = storedCrmToken();
      const res = await fetch(`${CRM_API_URL}/contacts/${contactId}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const result = await res.json();
      if (res.ok && result.success) {
        showToastMsg(`Contact '${contactName}' deleted successfully.`, "success");
        await fetchContacts();
      }
    } catch (err) {
      showToastMsg(err.message || "Error deleting contact.", "error");
    }
  };

  const campaigns = campaignData?.campaigns || [];
  const visible = selectedIdentity === null ? contacts :
    (campaignData?.leads || []).filter(row => selectedIdentity && row.campaignKey === selectedIdentity);
  const filteredContacts = filterContacts(visible, searchQuery);

  // Pagination State: 12 contacts per page (4-column grid)
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 12;

  const totalPages = Math.ceil(filteredContacts.length / ITEMS_PER_PAGE) || 1;
  const page = Math.min(currentPage, totalPages);
  const paginatedContacts = filteredContacts.slice(
    (page - 1) * ITEMS_PER_PAGE,
    page * ITEMS_PER_PAGE
  );

  const pageIds = paginatedContacts.map((contact) => contact.id);
  const allOnPageSelected = isAllSelected(selectedIds, pageIds);
  const someOnPageSelected = isSomeSelected(selectedIds, pageIds);

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someOnPageSelected;
  }, [someOnPageSelected]);

  const handleToggleContact = (id) => {
    setSelectedIds((prev) => toggleSelection(prev, id));
  };

  const handleSelectPage = (checked) => {
    setSelectedIds((prev) => setPageSelected(prev, pageIds, checked));
  };

  const handleExportSelected = () => {
    const rows = contacts.filter((contact) => selectedIds.has(contact.id));
    if (rows.length === 0) return;
    const blob = new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'contacts_selected.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToastMsg(`Exported ${rows.length} contact(s) to CSV.`, 'success');
  };

  const executeBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    setBulkDeleting(true);
    const token = storedCrmToken();
    const failed = [];
    let deleted = 0;

    for (const id of ids) {
      const contact = contacts.find((item) => item.id === id);
      try {
        const res = await fetch(`${CRM_API_URL}/contacts/${contact?._id || id}`, {
          method: 'DELETE',
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        const result = await res.json().catch(() => ({}));
        if (res.ok && result.success) deleted += 1;
        else failed.push(id);
      } catch {
        failed.push(id);
      }
    }

    setSelectedIds(new Set(failed));
    setBulkDeleting(false);
    if (failed.length > 0) {
      showToastMsg(`Deleted ${deleted} contact(s); ${failed.length} failed.`, 'error');
    } else {
      showToastMsg(`Deleted ${deleted} contact(s) successfully.`, 'success');
    }
    await fetchContacts();
  };

  function handleBulkDelete() {
    if (bulkDeleting || selectedIds.size === 0) return;
    if (window.confirm(`Delete ${selectedIds.size} selected contact(s)? This cannot be undone.`)) {
      executeBulkDelete();
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-4 space-y-4 w-full animate-in fade-in duration-150">
      
      {/* Toast Alert Banner */}
      {toast && (
        <div className={`p-3 rounded-xl border text-xs font-normal flex items-center justify-between shadow-2xs transition-all animate-in fade-in ${
          toast.type === 'error' ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
        }`}>
          <div className="flex items-center gap-2">
            {toast.type === 'error' ? <AlertCircle className="w-4 h-4 text-rose-600" /> : <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
            <span>{toast.msg}</span>
          </div>
          <button onClick={() => setToast(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Header Bar */}
      <div className="crm-hero p-4 sm:p-5 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-sky-500 to-blue-600 text-white flex items-center justify-center shadow-2xs shrink-0">
            <BookUser className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-800 tracking-tight">
                WhatsApp Campaign Contacts
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-normal bg-sky-50 text-sky-700 border border-sky-200 font-mono">
                {filteredContacts.length} Contacts
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 font-normal">
              Select a CRM or Meta campaign, or upload a spreadsheet. Counts show eligible mobile numbers.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:justify-end" data-tour="header-actions">
          {/* Download Template Button */}
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="px-3 py-2 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 font-normal text-xs flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-200 shadow-2xs"
            title="Download sample CSV format (First name, Phone, Email, Identity)"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            <span>Template</span>
          </button>

          {/* Upload Excel Sheet Modal Trigger */}
          <button
            type="button"
            onClick={() => setShowUploadExcelModal(true)}
            className="px-3 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-normal text-xs flex items-center gap-1.5 transition-colors cursor-pointer border border-emerald-200 shadow-2xs"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Upload campaign</span>
          </button>

          {/* Normal Form Fill Add Contact */}
          <button
            type="button"
            onClick={() => {
              setFormData({ name: '', phone: '', email: '', identity: 'Client' });
              setPhoneError('');
              setEmailError('');
              setShowAddModal(true);
            }}
            className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-medium text-xs flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Contact</span>
          </button>

          {/* Guided Tour Trigger */}
          <button
            type="button"
            onClick={() => setTourOpen(true)}
            className="px-3 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-600 font-normal text-xs flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-200 shadow-2xs"
            title="Show the guided tour"
          >
            <HelpCircle className="w-3.5 h-3.5 text-sky-600" />
            <span>Tour</span>
          </button>
        </div>
      </div>

      {/* Search & Identity Filter Toolbar */}
      <div className="bg-white rounded-xl p-3 sm:p-3.5 border border-slate-200/90 shadow-2xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3" data-tour="filters">
        
        {/* Search Input */}
        <div className="relative w-full md:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search name, phone, email, identity..."
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
            className="w-full pl-9 pr-7 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 font-normal placeholder-slate-400 focus:outline-none focus:bg-white focus:border-sky-500"
          />
          {searchQuery && (
            <button onClick={() => { setSearchQuery(''); setCurrentPage(1); }} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Identity Filters */}
        <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
          <Tag className="w-3 h-3 text-slate-400" />
          <select aria-label="Contact audience" className="max-w-[260px] rounded-lg border p-2 text-xs"
            value={selectedIdentity || ''} onChange={e => { setSelectedIdentity(e.target.value); setSelectedIds(new Set()); setCurrentPage(1); }}>
                  <option value="">Choose a campaign</option>
                  {campaigns.map(c => <option key={c.key} value={c.key}>{c.source} · {c.name} ({c.count})</option>)}
          </select>
          <button type="button" className="text-xs underline" onClick={() => { setSelectedIdentity(null); setSelectedIds(new Set()); setCurrentPage(1); fetchContacts(true); }}>{selectedIdentity === null ? 'Viewing saved directory' : 'Saved directory'}</button>
          {!refreshing && !campaignData && <span role="alert">Campaign data unavailable</span>}
        </div>

        <button
          type="button"
          onClick={() => fetchContacts()}
          disabled={refreshing}
          className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-600 font-normal text-xs flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-200 shrink-0 disabled:opacity-50"
        >
          {refreshing ? <AotmsSpinner size={14} /> : <RotateCw className="w-3.5 h-3.5" />}
          <span>Refresh</span>
        </button>
      </div>

      {/* CONTACTS CARDS GRID */}
      {loading ? (
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 shadow-xs">
          <AotmsSpinner size={38} text="Loading campaign contacts..." />
        </div>
      ) : filteredContacts.length === 0 ? (
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 shadow-xs space-y-2.5">
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center mx-auto">
            <BookUser className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-semibold text-slate-800">{selectedIdentity === '' ? 'Choose a campaign' : 'No contacts found'}</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto font-normal">
            {searchQuery || selectedIdentity !== null
              ? 'Choose a CRM campaign, Meta campaign or named upload.'
              : 'Add your first contact via form fill or upload a CSV file.'}
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              onClick={() => setShowUploadExcelModal(true)}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-normal text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload campaign</span>
            </button>
            <button
              onClick={() => setShowAddModal(true)}
              className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-normal text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Contact</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Bulk selection bar (saved directory only) */}
          {selectedIdentity === null && paginatedContacts.length > 0 && (
            <div className="bg-white rounded-xl px-3 py-2 border border-slate-200/90 shadow-2xs flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none py-1">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allOnPageSelected}
                  onChange={(e) => handleSelectPage(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 accent-sky-600 cursor-pointer"
                />
                <span>Select page ({pageIds.length})</span>
              </label>
              {selectedIds.size > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-700">{selectedIds.size} selected</span>
                  <button
                    type="button"
                    onClick={handleExportSelected}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-normal flex items-center gap-1 cursor-pointer"
                    title="Download selected contacts as CSV"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Export CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBulkDelete}
                    disabled={bulkDeleting}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-normal flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {bulkDeleting ? <AotmsSpinner size={12} /> : <Trash2 className="w-3.5 h-3.5" />}
                    <span>{bulkDeleting ? 'Deleting...' : 'Delete selected'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="px-2 py-1.5 rounded-lg text-slate-500 hover:text-slate-700 text-xs font-normal cursor-pointer underline underline-offset-2"
                  >
                    Clear
                  </button>
                </div>
              ) : (
                <span className="text-[11px] text-slate-400 font-normal">Select contacts to export or delete in bulk</span>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5" data-tour="grid">
            {paginatedContacts.map((contact, index) => {
              const cleanPhone = (contact.phone || '').replace(/[^0-9]/g, '');
              const initials = contact.name ? contact.name.charAt(0).toUpperCase() : 'C';

              return (
                <div
                  key={contact._id || contact.id}
                  className="p-3.5 sm:p-4 rounded-xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-md hover:border-sky-300 transition-all duration-150 flex flex-col justify-between space-y-3 group relative overflow-hidden"
                >
                  <div className="space-y-2.5">
                    
                    {/* Initials Avatar, Identity Tag, Bulk Select */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="relative w-9 h-9 rounded-xl bg-gradient-to-tr from-sky-500 to-indigo-500 p-[1.5px] shadow-2xs group-hover:scale-105 transition-transform">
                        <div className="w-full h-full rounded-[10px] bg-white flex items-center justify-center text-sm font-semibold text-slate-800">
                          {initials}
                        </div>
                        <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white bg-emerald-500" />
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md font-normal text-[10px] font-mono border bg-sky-50 text-sky-700 border-sky-200 truncate max-w-[120px]">
                          🏷️ {contact.identity || 'General'}
                        </span>
                        {selectedIdentity === null && (
                          <label className="p-1 -m-1 flex items-center cursor-pointer" title={`Select ${contact.name}`}>
                            <input
                              type="checkbox"
                              checked={selectedIds.has(contact.id)}
                              onChange={() => handleToggleContact(contact.id)}
                              aria-label={`Select ${contact.name}`}
                              className="w-4 h-4 rounded border-slate-300 accent-sky-600 cursor-pointer"
                            />
                          </label>
                        )}
                      </div>
                    </div>

                    {/* Contact Name */}
                    <div>
                      <h3 className="text-sm font-medium text-slate-800 group-hover:text-sky-600 transition-colors truncate">
                        {contact.name}
                      </h3>
                    </div>

                    {/* Phone & Email Details */}
                    <div className="space-y-1 text-xs pt-0.5">
                      <div className="flex items-center gap-1.5 text-emerald-700 font-normal font-mono">
                        <Phone className="w-3 h-3 shrink-0" />
                        <span>+91 {contact.phone}</span>
                      </div>

                      {contact.email && (
                        <div className="flex items-center gap-1.5 text-slate-500 font-normal truncate font-mono">
                          <Mail className="w-3 h-3 text-sky-600 shrink-0" />
                          <span className="truncate">{contact.email}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Read Rate / Segment Badge */}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-[10px] text-slate-400 font-normal uppercase font-mono">Segment</span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-normal font-mono flex items-center gap-1 uppercase">
                      <Activity className="w-2.5 h-2.5 text-emerald-600" />
                      <span>{contact.segment || 'New'}</span>
                    </span>
                  </div>

                  {selectedIdentity === null && (
                  <div className="pt-2 flex items-center justify-between gap-1.5 border-t border-slate-100" data-tour={index === 0 ? 'card-actions' : undefined}>
                    <button
                      type="button"
                      onClick={() => handleOpenEditModal(contact)}
                      className="py-1 px-2.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 font-normal text-xs flex items-center justify-center gap-1 border border-sky-200 transition-colors cursor-pointer flex-1"
                      title="Edit Contact details"
                    >
                      <Pencil className="w-3 h-3 text-sky-600" />
                      <span>Edit</span>
                    </button>

                    {/* Direct Chat */}
                    <a
                      href={`https://wa.me/${cleanPhone.startsWith('91') ? cleanPhone : '91' + cleanPhone}`}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition-colors"
                      title="Chat on WhatsApp"
                    >
                      <WhatsApp className="w-3 h-3 text-emerald-600" />
                    </a>

                    {/* Phone Call */}
                    <a
                      href={`tel:${contact.phone}`}
                      className="p-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 transition-colors"
                      title="Direct Call"
                    >
                      <Phone className="w-3 h-3" />
                    </a>

                    {/* Delete */}
                    <button
                      type="button"
                      onClick={() => handleDeleteContact(contact._id || contact.id, contact.name)}
                      className="p-1.5 rounded-lg bg-slate-50 hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 transition-colors cursor-pointer"
                      title="Delete Contact"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>)}

                </div>
              );
            })}
          </div>

          {/* Pagination Footer Controls */}
          {filteredContacts.length > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between p-3.5 bg-white border border-slate-200/90 rounded-xl shadow-2xs gap-3" data-tour="pagination">
              <div className="text-xs font-normal text-slate-500">
                Showing <span className="text-slate-800 font-medium">{paginatedContacts.length > 0 ? (page - 1) * ITEMS_PER_PAGE + 1 : 0}</span> to <span className="text-slate-800 font-medium">{Math.min(page * ITEMS_PER_PAGE, filteredContacts.length)}</span> of <span className="text-slate-800 font-medium">{filteredContacts.length}</span> contacts
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCurrentPage(Math.max(page - 1, 1))}
                  disabled={page === 1}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-normal text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>

                <span className="px-2.5 py-1 text-xs font-normal text-slate-700 bg-slate-100 rounded-md font-mono">
                  Page {page} of {totalPages}
                </span>

                <button
                  type="button"
                  onClick={() => setCurrentPage(Math.min(page + 1, totalPages))}
                  disabled={page >= totalPages}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-normal text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center gap-1"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: ADD CONTACT FORM */}
      {/* ========================================================================= */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          
          <div className="relative w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl p-5 sm:p-6 space-y-4 my-auto text-slate-900">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center shadow-xs">
                  <BookUser className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-800">
                    Add New Contact Profile
                  </h3>
                  <p className="text-[11px] text-slate-500 font-normal">
                    All fields marked with <span className="text-rose-500">*</span> are required.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-400 hover:text-slate-700 border border-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmitContact} id="contact-form" className="space-y-3.5 text-xs">
              
              {/* Full Name */}
              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1">
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    required
                    placeholder="e.g. Ramesh Kumar"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full pl-9 pr-3.5 py-2 rounded-lg bg-white border border-slate-200 text-slate-900 font-normal text-xs placeholder-slate-400 focus:outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500/20 transition-all"
                  />
                </div>
              </div>

              {/* WhatsApp Mobile Number */}
              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1">
                  WhatsApp Mobile Number <span className="text-rose-500">*</span>
                </label>
                <div className="relative flex items-center">
                  <div className="absolute left-3 flex items-center gap-1 text-slate-500 font-mono font-normal pointer-events-none text-xs">
                    <Phone className="w-3.5 h-3.5 text-emerald-600" />
                    <span>+91</span>
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={10}
                    placeholder="9876543210 (10 digits)"
                    value={formData.phone}
                    onChange={handlePhoneChange}
                    className={`w-full pl-14 pr-3.5 py-2 rounded-lg bg-white border text-slate-900 font-mono font-normal text-xs placeholder-slate-400 focus:outline-none transition-all ${
                      phoneError ? 'border-rose-500 focus:ring-1 focus:ring-rose-500/20' : 'border-slate-200 focus:border-sky-500 focus:ring-1 focus:ring-sky-500/20'
                    }`}
                  />
                </div>
                {phoneError ? (
                  <p className="text-[11px] text-rose-600 font-normal mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" />
                    <span>{phoneError}</span>
                  </p>
                ) : (
                  <p className="text-[10px] text-slate-400 font-normal mt-1 flex items-center gap-1 font-mono">
                    <Check className="w-3 h-3 text-emerald-600" />
                    <span>Formatted as +91 {formData.phone || 'XXXXXXXXXX'}</span>
                  </p>
                )}
              </div>

              {/* Email Address */}
              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1">
                  Email Address <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="email"
                    required
                    placeholder="ramesh@company.com"
                    value={formData.email}
                    onChange={handleEmailChange}
                    className={`w-full pl-9 pr-3.5 py-2 rounded-lg bg-white border text-slate-900 font-mono font-normal text-xs placeholder-slate-400 focus:outline-none transition-all ${
                      emailError ? 'border-rose-500 focus:ring-1 focus:ring-rose-500/20' : 'border-slate-200 focus:border-sky-500 focus:ring-1 focus:ring-sky-500/20'
                    }`}
                  />
                </div>
                {emailError && <p className="text-[11px] text-rose-600 font-normal mt-1">{emailError}</p>}
              </div>

              {/* Identity Field */}
              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1">
                  Identity (Category Tag) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Tag className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    required
                    placeholder="e.g. Client, Lead, Vendor..."
                    value={formData.identity}
                    onChange={(e) => setFormData({ ...formData, identity: e.target.value })}
                    className="w-full pl-9 pr-3.5 py-2 rounded-lg bg-white border border-slate-200 text-slate-900 font-normal text-xs placeholder-slate-400 focus:outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500/20 transition-all"
                  />
                </div>

                {/* Identity Quick Click Suggestions */}
                <div className="flex items-center gap-1 flex-wrap pt-1.5">
                  <span className="text-[10px] text-slate-400 font-normal uppercase">Quick:</span>
                  {['General', 'Client', 'Vendor', 'Partner'].map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setFormData({ ...formData, identity: tag })}
                      className={`px-2 py-0.5 rounded text-[10px] font-normal border transition-colors cursor-pointer ${
                        formData.identity === tag
                          ? 'bg-slate-800 text-white border-slate-800'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>

            </form>

            {/* Modal Actions */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-600 font-normal text-xs border border-slate-200 transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="submit"
                form="contact-form"
                disabled={submitting || !!phoneError || !!emailError}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-medium text-xs flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {submitting ? <RotateCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>{submitting ? 'Saving...' : 'Save Contact'}</span>
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: EDIT CONTACT FORM PROFILE */}
      {/* ========================================================================= */}
      {showEditModal && editingContact && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="relative w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl p-5 sm:p-6 space-y-4 my-auto text-slate-900">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center shadow-xs">
                  <Pencil className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-800">
                    Edit Contact Profile
                  </h3>
                  <p className="text-[11px] text-slate-500 font-normal">
                    Update profile for <span className="font-medium text-slate-800">{editingContact.name}</span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => { setShowEditModal(false); setEditingContact(null); }}
                className="p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-400 hover:text-slate-700 border border-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Edit Form */}
            <form onSubmit={handleUpdateContactSubmit} className="space-y-3.5 text-xs">
              {/* Full Name */}
              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1">
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editFormData.name}
                  onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-normal text-slate-900 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500"
                />
              </div>

              {/* 10-Digit Mobile */}
              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1">
                  10-Digit Mobile Number <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-normal text-slate-400">+91</span>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={editFormData.phone}
                    onChange={(e) => {
                      const digits = normalizePhoneInput(e.target.value);
                      setEditFormData({ ...editFormData, phone: digits });
                      setEditPhoneError(validatePhone(digits));
                    }}
                    className={`w-full pl-11 pr-3 py-2 rounded-lg border text-xs font-normal font-mono text-slate-900 bg-slate-50 focus:bg-white focus:outline-none ${
                      editPhoneError ? 'border-rose-500 focus:border-rose-500' : 'border-slate-200 focus:border-sky-500'
                    }`}
                  />
                </div>
                {editPhoneError && (
                  <p className="text-[11px] text-rose-600 font-normal mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" />
                    <span>{editPhoneError}</span>
                  </p>
                )}
              </div>

              {/* Email */}
              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  value={editFormData.email}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEditFormData({ ...editFormData, email: val });
                    setEditEmailError(val.trim() ? validateEmail(val) : '');
                  }}
                  className={`w-full px-3 py-2 rounded-lg border text-xs font-normal text-slate-900 bg-slate-50 focus:bg-white focus:outline-none ${
                    editEmailError ? 'border-rose-500 focus:border-rose-500' : 'border-slate-200 focus:border-sky-500'
                  }`}
                />
                {editEmailError && (
                  <p className="text-[11px] text-rose-600 font-normal mt-1">{editEmailError}</p>
                )}
              </div>

              {/* Identity */}
              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1">Contact Identity</label>
                <input
                  type="text"
                  value={editFormData.identity}
                  onChange={(e) => setEditFormData({ ...editFormData, identity: e.target.value })}
                  placeholder="e.g. Client, Vendor"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-normal text-slate-900 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500"
                />
              </div>

              {/* Segment */}
              <div>
                <label className="block text-xs font-normal text-slate-700 mb-1">Segment</label>
                <select
                  value={editFormData.segment}
                  onChange={(e) => setEditFormData({ ...editFormData, segment: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-normal text-slate-900 bg-slate-50 focus:bg-white focus:outline-none focus:border-sky-500"
                >
                  <option value="New">New</option>
                  <option value="Active">Active</option>
                  <option value="Engaged">Engaged</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => { setShowEditModal(false); setEditingContact(null); }}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-normal text-xs hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={submitting || !!editPhoneError || !!editEmailError}
                  className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-medium text-xs shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>

          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: UPLOAD EXCEL SHEET */}
      {/* ========================================================================= */}
      {showUploadExcelModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="relative w-full max-w-xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden my-auto p-5 sm:p-6 space-y-4">
            
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <FileSpreadsheet className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-800">Upload campaign</h3>
                  <p className="text-[11px] text-slate-500 font-normal">Import multiple WhatsApp contacts from CSV file.</p>
                </div>
              </div>
              <button onClick={() => setShowUploadExcelModal(false)} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <label className="block text-sm font-medium">Campaign name
              <input required className="mt-1 w-full rounded-lg border p-2" value={uploadName}
                onChange={e => setUploadName(e.target.value)} placeholder="Enter a campaign name" />
            </label>
            {/* Download Template Notice Banner */}
            <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
              <div>
                <div className="font-medium text-emerald-900 flex items-center gap-1.5">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Column Format</span>
                </div>
                <p className="text-[11px] text-emerald-800 mt-0.5 font-normal">
                  Columns: <span className="font-mono text-emerald-900">First name, Phone, Email, Identity</span>
                </p>
              </div>

              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-emerald-100 text-emerald-900 font-normal text-xs flex items-center gap-1 border border-emerald-300 shadow-2xs cursor-pointer shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" />
                <span>Template</span>
              </button>
            </div>

            <div className="space-y-3">
              <input
                type="file"
                ref={fileInputRef}
                accept=".csv"
                onChange={handleExcelFileUploaded}
                className="hidden"
              />
              <div
                onClick={() => fileInputRef.current?.click()}
                className="p-6 rounded-xl border-2 border-dashed border-slate-200 hover:border-emerald-500 bg-slate-50/50 hover:bg-emerald-50/30 text-center space-y-2 cursor-pointer transition-colors"
              >
                <Upload className="w-6 h-6 text-emerald-600 mx-auto" />
                <div>
                  <span className="text-xs font-medium text-slate-700">
                    {excelFileName ? excelFileName : 'Click to select CSV contact sheet file'}
                  </span>
                  <p className="text-[10px] text-slate-400 mt-0.5 font-normal">Columns: Name, Phone, Email, Identity</p>
                </div>
              </div>

              {excelPreviewData.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">Preview ({excelPreviewData.length} Contacts Found)</span>
                  </div>
                  <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg text-xs">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-50 text-slate-600 font-normal text-[11px] sticky top-0">
                        <tr>
                          <th className="p-2">Name</th>
                          <th className="p-2">Phone</th>
                          <th className="p-2">Email</th>
                          <th className="p-2">Identity</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700 font-mono text-xs">
                        {excelPreviewData.slice(0, 10).map((row, idx) => (
                          <tr key={idx}>
                            <td className="p-2 font-sans font-normal text-slate-800">{row.name}</td>
                            <td className="p-2 text-emerald-700 font-normal">{row.phone}</td>
                            <td className="p-2 font-normal text-slate-600">{row.email}</td>
                            <td className="p-2 font-normal text-slate-600">{row.identity || 'Client'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowUploadExcelModal(false)}
                className="px-4 py-2 rounded-lg bg-slate-100 text-slate-600 font-normal text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleBulkImportSubmit}
                disabled={importingExcel || !uploadName.trim() || excelPreviewData.length === 0}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs flex items-center gap-1.5 shadow-2xs disabled:opacity-50"
              >
                {importingExcel ? <RotateCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>{importingExcel ? 'Importing...' : 'Confirm Bulk Import'}</span>
              </button>
            </div>

          </div>
        </div>
      )}

      {tourOpen && <ContactsTour onClose={closeTour} />}

    </div>
  );
}

