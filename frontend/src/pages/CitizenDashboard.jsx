import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { resolveMediaUrl } from '../config/api';
import NotificationBell from '../components/NotificationBell';

export default function CitizenDashboard() {
  const { user, token, logout, API_BASE } = useAuth();
  const navigate = useNavigate();

  const [complaints, setComplaints] = useState([]);
  const [notifRefresh, setNotifRefresh] = useState(0);
  const [loading, setLoading] = useState(true);

  // Filters & Sorting (Strict FCFS capability)
  const [sort, setSort] = useState('newest');
  const [categoryFilter, setCategoryFilter] = useState('All Categories');
  const [statusFilter, setStatusFilter] = useState('All Statuses');
  const [searchQuery, setSearchQuery] = useState('');

  // Selected complaint for timeline details modal
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  // New Complaint Form State
  const [showNewModal, setShowNewModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [formData, setFormData] = useState({
    title: '',
    category: 'Potholes and Road Damage',
    description: '',
    location: '',
    latitude: '',
    longitude: '',
    location_accuracy: '',
    location_capture_method: 'MANUAL',
    priority: 'Medium'
  });
  // Multiple Photos state (up to 5 photos)
  const [photoFiles, setPhotoFiles] = useState([]);
  const [photoPreviews, setPhotoPreviews] = useState([]);

  // Hierarchical Location (State -> District -> City -> Street)
  const [locState, setLocState] = useState('Tamil Nadu');
  const [locDistrict, setLocDistrict] = useState('');
  const [locCity, setLocCity] = useState('');
  const [locStreet, setLocStreet] = useState('');

  const [stateList, setStateList] = useState([]);
  const [districtList, setDistrictList] = useState([]);
  const [cityList, setCityList] = useState([]);
  const [streetSuggestions, setStreetSuggestions] = useState([]);

  const [isSearchingStreets, setIsSearchingStreets] = useState(false);
  const [showStateDropdown, setShowStateDropdown] = useState(false);
  const [showDistrictDropdown, setShowDistrictDropdown] = useState(false);
  const [showCityDropdown, setShowCityDropdown] = useState(false);
  const [showStreetDropdown, setShowStreetDropdown] = useState(false);

  const [isStateVerified, setIsStateVerified] = useState(true);
  const [isDistrictVerified, setIsDistrictVerified] = useState(false);
  const [isCityVerified, setIsCityVerified] = useState(false);
  const [isStreetVerified, setIsStreetVerified] = useState(false);
  const [isLocationVerified, setIsLocationVerified] = useState(false);

  const streetSearchTimeoutRef = useRef(null);
  const locationHierarchyContainerRef = useRef(null);
  const streetContainerRef = useRef(null);

  // Geolocation & Live Address Detection State
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationSuccess, setLocationSuccess] = useState(false);
  const [detectedCoords, setDetectedCoords] = useState(null); // { latitude, longitude, accuracy }
  const [isLiveTracking, setIsLiveTracking] = useState(false);
  const [watchId, setWatchId] = useState(null);
  const [lastGeocodedCoords, setLastGeocodedCoords] = useState(null);
  const [userEditedAddress, setUserEditedAddress] = useState(false);

  // Individual Worker Rating & Feedback Modal State
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewComplaint, setReviewComplaint] = useState(null);
  const [eligibilityData, setEligibilityData] = useState(null);
  const [loadingEligibility, setLoadingEligibility] = useState(false);
  const [workerRatings, setWorkerRatings] = useState({});
  const [overallComplaintReview, setOverallComplaintReview] = useState('');
  const [reviewPhotoFile, setReviewPhotoFile] = useState(null);
  const [reviewPhotoPreview, setReviewPhotoPreview] = useState(null);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [feedbackSuccessNotice, setFeedbackSuccessNotice] = useState(null);

  // Delete & Cancellation Modal State
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState(null);
  const [modalMode, setModalMode] = useState('delete'); // 'delete' or 'cancel'
  const [cancelReasonCategory, setCancelReasonCategory] = useState('Issue already resolved / fixed');
  const [cancelNotes, setCancelNotes] = useState('');
  const [cancelProofFile, setCancelProofFile] = useState(null);
  const [cancelProofPreview, setCancelProofPreview] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [actionFeedback, setActionFeedback] = useState(null); // { type: 'success' | 'error', message: '' }

  const [categories, setCategories] = useState([
    'Potholes and Road Damage',
    'Garbage and Sanitation',
    'Street Lighting',
    'Water Leakage',
    'Drainage and Sewerage',
    'Parks & Public Spaces',
    'Public Buildings & Facilities',
    'Environment & Pollution',
    'Flood Control & Water Resources',
    'Public Transport Infrastructure'
  ]);

  useEffect(() => {
    fetch(`${API_BASE}/categories`)
      .then(res => res.ok ? res.json() : [])
      .then(cats => {
        if (cats && cats.length > 0) {
          const names = Array.from(new Set(cats.map(c => c.name)));
          setCategories(names);
        }
      })
      .catch(() => {});
  }, []);

  // Fetch Complaints
  const loadComplaints = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (sort) params.append('sort', sort);
      if (categoryFilter !== 'All Categories') params.append('category', categoryFilter);
      if (statusFilter !== 'All Statuses') params.append('status', statusFilter);
      if (searchQuery.trim()) params.append('search', searchQuery.trim());

      const res = await fetch(`${API_BASE}/citizen/my-complaints?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setComplaints(data);
      }
    } catch (err) {
      console.error('Error fetching complaints:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadNotifications = () => {
    setNotifRefresh(prev => prev + 1);
  };

  useEffect(() => {
    loadComplaints();
    loadNotifications();
  }, [sort, categoryFilter, statusFilter]);

  // View Detailed Timeline
  const openDetails = async (complaintId) => {
    try {
      setDetailsLoading(true);
      const res = await fetch(`${API_BASE}/complaints/${complaintId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setSelectedComplaint(data);
      }
    } catch (err) {
      console.error('Error loading complaint details:', err);
    } finally {
      setDetailsLoading(false);
    }
  };

  // Load States on mount
  useEffect(() => {
    if (token) {
      fetch(`${API_BASE}/location/states`, { headers: { Authorization: `Bearer ${token}` } })
        .then(r => r.ok ? r.json() : [])
        .then(data => setStateList(Array.isArray(data) ? data : []))
        .catch(() => {});
    }
  }, [token]);

  // Load Districts when State changes
  useEffect(() => {
    if (locState && token) {
      fetch(`${API_BASE}/location/districts?state=${encodeURIComponent(locState)}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(r => r.ok ? r.json() : [])
        .then(data => setDistrictList(Array.isArray(data) ? data : []))
        .catch(() => {});
    } else {
      setDistrictList([]);
    }
  }, [locState, token]);

  // Load Cities when District or State changes
  useEffect(() => {
    if (locDistrict && token) {
      fetch(`${API_BASE}/location/cities?state=${encodeURIComponent(locState)}&district=${encodeURIComponent(locDistrict)}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(r => r.ok ? r.json() : [])
        .then(data => setCityList(Array.isArray(data) ? data : []))
        .catch(() => {});
    } else {
      setCityList([]);
    }
  }, [locDistrict, locState, token]);

  // Close location recommendations when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (locationHierarchyContainerRef.current && !locationHierarchyContainerRef.current.contains(e.target)) {
        setShowStateDropdown(false);
        setShowDistrictDropdown(false);
        setShowCityDropdown(false);
        setShowStreetDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Handle Photo Select (Up to 5 photos)
  const handlePhotosChange = (e) => {
    const selectedFiles = Array.from(e.target.files || []);
    if (selectedFiles.length === 0) return;

    const validFiles = [];
    let hasOversized = false;

    selectedFiles.forEach(file => {
      if (file.size > 10 * 1024 * 1024) {
        hasOversized = true;
      } else if (file.type.startsWith('image/')) {
        validFiles.push(file);
      }
    });

    if (hasOversized) {
      setFormError('One or more files exceeded the 10MB size limit.');
    }

    const availableSlots = 5 - photoFiles.length;
    if (availableSlots <= 0) {
      setFormError('Maximum 5 photo attachments allowed.');
      return;
    }

    const filesToAdd = validFiles.slice(0, availableSlots);
    if (validFiles.length > availableSlots) {
      setFormError(`Only ${availableSlots} more photo(s) could be attached. Maximum 5 photos allowed.`);
    } else if (!hasOversized) {
      setFormError('');
    }

    const newPreviews = filesToAdd.map(f => URL.createObjectURL(f));
    setPhotoFiles(prev => [...prev, ...filesToAdd]);
    setPhotoPreviews(prev => [...prev, ...newPreviews]);
  };

  const handleRemovePhoto = (index) => {
    setPhotoFiles(prev => prev.filter((_, i) => i !== index));
    setPhotoPreviews(prev => prev.filter((_, i) => i !== index));
  };

  // 1. Select State from recommendations
  const handleSelectState = (stateName) => {
    setLocState(stateName);
    setIsStateVerified(true);
    setShowStateDropdown(false);
    // Reset subordinate selections
    setLocDistrict('');
    setIsDistrictVerified(false);
    setLocCity('');
    setIsCityVerified(false);
    setLocStreet('');
    setIsStreetVerified(false);
    setIsLocationVerified(false);
    setLocationSuccess(false);
  };

  // 2. Select District from recommendations
  const handleSelectDistrict = (distName) => {
    setLocDistrict(distName);
    setIsDistrictVerified(true);
    setShowDistrictDropdown(false);
    // Reset subordinate selections
    setLocCity('');
    setIsCityVerified(false);
    setLocStreet('');
    setIsStreetVerified(false);
    setIsLocationVerified(false);
    setLocationSuccess(false);
  };

  // 3. Select City / Town / Area from recommendations
  const handleSelectCity = (cityName) => {
    setLocCity(cityName);
    setIsCityVerified(true);
    setShowCityDropdown(false);
    setLocStreet('');
    setIsStreetVerified(false);
    setIsLocationVerified(false);
    setLocationSuccess(false);
  };

  // 4. Street / Locality Search with Fuzzy Recommendations (all streets)
  const handleStreetInputChange = (value) => {
    setLocStreet(value);
    setIsStreetVerified(false);
    setIsLocationVerified(false);
    setLocationSuccess(false);

    if (streetSearchTimeoutRef.current) {
      clearTimeout(streetSearchTimeoutRef.current);
    }

    if (!value || value.trim().length < 2) {
      setStreetSuggestions([]);
      setShowStreetDropdown(false);
      setIsSearchingStreets(false);
      return;
    }

    setIsSearchingStreets(true);
    streetSearchTimeoutRef.current = setTimeout(async () => {
      try {
        const queryParams = new URLSearchParams({
          street: value.trim(),
          city: locCity || '',
          district: locDistrict || '',
          state: locState || ''
        });
        const res = await fetch(`${API_BASE}/location/streets?${queryParams.toString()}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.ok) {
          const list = await res.json();
          setStreetSuggestions(Array.isArray(list) ? list : []);
          setShowStreetDropdown(true);
        } else {
          setStreetSuggestions([]);
        }
      } catch (err) {
        console.warn('Street search error:', err);
        setStreetSuggestions([]);
      } finally {
        setIsSearchingStreets(false);
      }
    }, 250);
  };

  // Select verified Street / Locality from recommendations
  const handleSelectStreetSuggestion = (item) => {
    const chosenStreet = item.street || item.name;
    const chosenCity = item.city || locCity;
    const chosenDistrict = item.district || locDistrict;
    const chosenState = item.state || locState;

    setLocStreet(chosenStreet);
    if (!locCity && chosenCity) setLocCity(chosenCity);
    if (!locDistrict && chosenDistrict) setLocDistrict(chosenDistrict);
    if (!locState && chosenState) setLocState(chosenState);

    setIsStreetVerified(true);
    setIsCityVerified(true);
    setIsDistrictVerified(true);
    setIsStateVerified(true);
    setIsLocationVerified(true);
    setShowStreetDropdown(false);
    setStreetSuggestions([]);
    setLocationSuccess(true);
    setLocationError('');
    setFormError('');

    const fullAddress = item.display_name || [chosenStreet, chosenCity, chosenDistrict, chosenState].filter(Boolean).join(', ');

    setFormData(prev => ({
      ...prev,
      location: fullAddress,
      latitude: item.lat,
      longitude: item.lon,
      location_accuracy: '',
      location_capture_method: 'VERIFIED_SEARCH'
    }));

    setDetectedCoords({ latitude: item.lat, longitude: item.lon, accuracy: null });
  };

  // Calculate distance between two GPS coordinates in meters (Haversine formula)
  const getDistanceFromLatLonInMeters = (lat1, lon1, lat2, lon2) => {
    const R = 6371e3; // Earth radius in metres
    const φ1 = (lat1 * Math.PI) / 180;
    const φ2 = (lat2 * Math.PI) / 180;
    const Δφ = ((lat2 - lat1) * Math.PI) / 180;
    const Δλ = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
      Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
  };

  // Convert GPS Coordinates to Structured Address (State, District, City, Street)
  const reverseGeocode = async (latitude, longitude, accuracy) => {
    try {
      const res = await fetch(`${API_BASE}/location/reverse-geocode?lat=${encodeURIComponent(latitude)}&lng=${encodeURIComponent(longitude)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.state) { setLocState(data.state); setIsStateVerified(true); }
        if (data.district) { setLocDistrict(data.district); setIsDistrictVerified(true); }
        if (data.city) { setLocCity(data.city); setIsCityVerified(true); }
        if (data.street) { setLocStreet(data.street); setIsStreetVerified(true); }

        const fullAddr = data.address || [data.street, data.city, data.district, data.state].filter(Boolean).join(', ');
        setFormData(prev => ({
          ...prev,
          location: fullAddr,
          latitude: latitude,
          longitude: longitude,
          location_accuracy: accuracy ? Math.round(accuracy) : '',
          location_capture_method: 'GPS'
        }));
        setDetectedCoords({ latitude, longitude, accuracy: accuracy ? Math.round(accuracy) : null });
        setLastGeocodedCoords({ lat: latitude, lng: longitude });
        setIsLocationVerified(true);
        setShowStreetDropdown(false);
        setLocationSuccess(true);
        setLocationError('');
        setUserEditedAddress(false);
        setFormError('');
      } else {
        setFormData(prev => ({
          ...prev,
          latitude: latitude,
          longitude: longitude,
          location_accuracy: accuracy ? Math.round(accuracy) : '',
          location_capture_method: 'GPS'
        }));
        setDetectedCoords({ latitude, longitude, accuracy: accuracy ? Math.round(accuracy) : null });
        setIsLocationVerified(true);
        setLocationSuccess(true);
        setLocationError(data.error || 'GPS detected. Street lookup timed out. Please choose from recommendations.');
      }
    } catch (err) {
      console.warn('Reverse geocode request error:', err);
      setFormData(prev => ({
        ...prev,
        latitude: latitude,
        longitude: longitude,
        location_accuracy: accuracy ? Math.round(accuracy) : '',
        location_capture_method: 'GPS'
      }));
      setDetectedCoords({ latitude, longitude, accuracy: accuracy ? Math.round(accuracy) : null });
      setIsLocationVerified(true);
      setLocationSuccess(true);
      setLocationError('GPS coordinates captured. Please select your street from recommendations.');
    }
  };

  // Option A: One-Time Device Location Detection
  const handleDetectCurrentLocation = () => {
    setLocationError('');
    setLocationSuccess(false);

    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported by your browser. Please enter your address manually.');
      return;
    }

    setLocating(true);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        await reverseGeocode(latitude, longitude, accuracy);
        setLocating(false);
      },
      (error) => {
        setLocating(false);
        switch (error.code) {
          case error.PERMISSION_DENIED:
            setLocationError('Location permission was denied. Please allow location access in your browser or enter the address manually.');
            break;
          case error.POSITION_UNAVAILABLE:
            setLocationError('Location information is currently unavailable on your device. Please enter the address manually.');
            break;
          case error.TIMEOUT:
            setLocationError('Location detection timed out. Please retry or enter the address manually.');
            break;
          default:
            setLocationError(error.message || 'Unable to retrieve device location. Please enter the address manually.');
            break;
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 30000
      }
    );
  };

  // Stop Live Tracking
  const stopLiveTracking = () => {
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      setWatchId(null);
    }
    setIsLiveTracking(false);
  };

  // Option A (Continuous): Live Tracking Mode (Explicit Opt-In)
  const handleToggleLiveTracking = () => {
    if (isLiveTracking) {
      stopLiveTracking();
      return;
    }

    setLocationError('');
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported by your browser. Please enter your address manually.');
      return;
    }

    setIsLiveTracking(true);
    setLocating(true);

    const id = navigator.geolocation.watchPosition(
      async (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        setLocating(false);
        setDetectedCoords({ latitude, longitude, accuracy: accuracy ? Math.round(accuracy) : null });
        setFormData(prev => ({
          ...prev,
          latitude: latitude,
          longitude: longitude,
          location_accuracy: accuracy ? Math.round(accuracy) : '',
          location_capture_method: 'GPS'
        }));

        // Trigger reverse geocoding if moved > 25 meters or if first capture
        if (
          !lastGeocodedCoords ||
          getDistanceFromLatLonInMeters(lastGeocodedCoords.lat, lastGeocodedCoords.lng, latitude, longitude) > 25
        ) {
          if (!userEditedAddress) {
            await reverseGeocode(latitude, longitude, accuracy);
          }
        }
      },
      (error) => {
        setLocating(false);
        stopLiveTracking();
        switch (error.code) {
          case error.PERMISSION_DENIED:
            setLocationError('Location permission denied. Continuous tracking stopped. Please enter address manually.');
            break;
          case error.POSITION_UNAVAILABLE:
            setLocationError('Device position unavailable. Live tracking stopped.');
            break;
          case error.TIMEOUT:
            setLocationError('Location update timed out. Please retry.');
            break;
          default:
            setLocationError(error.message || 'Live tracking error.');
            break;
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 5000
      }
    );

    setWatchId(id);
  };

  // Reset to Manual Location Entry
  const handleClearGps = () => {
    stopLiveTracking();
    setDetectedCoords(null);
    setLastGeocodedCoords(null);
    setIsStreetVerified(false);
    setIsLocationVerified(false);
    setLocationSuccess(false);
    setLocationError('');
    setFormData(prev => ({
      ...prev,
      latitude: '',
      longitude: '',
      location_accuracy: '',
      location_capture_method: 'MANUAL'
    }));
  };

  // Safe modal close handler
  const handleCloseNewModal = () => {
    stopLiveTracking();
    setShowNewModal(false);
    setLocationError('');
    setLocationSuccess(false);
    setLocating(false);
    setPhotoFiles([]);
    setPhotoPreviews([]);
    setStreetSuggestions([]);
    setIsSearchingStreets(false);
    setShowStreetDropdown(false);
    setShowStateDropdown(false);
    setShowDistrictDropdown(false);
    setShowCityDropdown(false);
  };

  // Automatically clean up GPS watch on component unmount
  useEffect(() => {
    return () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
      }
    };
  }, [watchId]);

  // Submit Complaint
  const handleSubmitComplaint = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    if (!formData.title || !formData.title.trim()) {
      return setFormError('Complaint title is required');
    }
    if (!locState.trim() || !isStateVerified) {
      return setFormError('Please select a verified State from the recommendations.');
    }
    if (!locDistrict.trim() || !isDistrictVerified) {
      return setFormError('Please select a verified District from the recommendations.');
    }
    if (!locCity.trim() || !isCityVerified) {
      return setFormError('Please select a verified City / Town / Area from the recommendations.');
    }
    if (!locStreet.trim() || !isStreetVerified) {
      return setFormError('Please select a verified Street / Locality from the recommendations (all streets available in dropdown).');
    }

    const compiledLocation = formData.location || [locStreet.trim(), locCity.trim(), locDistrict.trim(), locState.trim()].filter(Boolean).join(', ');

    stopLiveTracking();
    setSubmitting(true);
    try {
      const data = new FormData();
      data.append('title', formData.title.trim());
      data.append('category', formData.category);
      data.append('description', formData.description.trim());
      data.append('location', compiledLocation);
      data.append('state', locState.trim());
      data.append('district', locDistrict.trim());
      data.append('city', locCity.trim());
      data.append('street', locStreet.trim());
      data.append('priority', formData.priority);
      if (formData.latitude) data.append('latitude', formData.latitude);
      if (formData.longitude) data.append('longitude', formData.longitude);
      if (formData.location_accuracy) data.append('location_accuracy', formData.location_accuracy);
      data.append('location_capture_method', formData.location_capture_method || 'VERIFIED_SEARCH');

      // Append all selected photos (up to 5 photos)
      photoFiles.forEach(file => {
        data.append('photos', file);
      });

      const res = await fetch(`${API_BASE}/citizen/complaints`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: data
      });

      const result = await res.json();
      if (!res.ok) {
        throw new Error(result.error || 'Failed to submit complaint');
      }

      setFormSuccess(`Complaint logged successfully! ID: ${result.complaint.complaint_code}`);
      setTimeout(() => {
        handleCloseNewModal();
        setFormSuccess('');
        setFormData({
          title: '',
          category: 'Potholes and Road Damage',
          description: '',
          location: '',
          latitude: '',
          longitude: '',
          location_accuracy: '',
          location_capture_method: 'MANUAL',
          priority: 'Medium'
        });
        setLocState('Tamil Nadu');
        setLocDistrict('');
        setLocCity('');
        setLocStreet('');
        setIsStateVerified(true);
        setIsDistrictVerified(false);
        setIsCityVerified(false);
        setIsStreetVerified(false);
        setDetectedCoords(null);
        setPhotoFiles([]);
        setPhotoPreviews([]);
        setIsLocationVerified(false);
        loadComplaints();
        loadNotifications();
      }, 1500);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // Deletion Eligibility and Status Validation
  const isEligibleForDelete = (complaint) => {
    if (!complaint) return false;
    // Only resolved municipal tickets cannot be deleted to preserve completed work audit records
    if (complaint.status === 'Resolved') return false;
    return true;
  };

  const getDeleteIneligibleReason = (complaint) => {
    if (!complaint) return '';
    if (complaint.status === 'Resolved') {
      return 'Complaint is officially resolved as completed municipal work.';
    }
    return '';
  };

  // Delete My Complaint (Permanent Database Removal)
  const promptDelete = (complaint) => {
    setActionFeedback(null);
    setDeleteConfirmTarget(complaint);
    setModalMode('delete');
    setCancelReasonCategory('Issue already resolved / fixed');
    setCancelNotes('');
    setCancelProofFile(null);
    setCancelProofPreview(null);
  };

  const executeDeleteComplaint = async (target) => {
    if (!target) return;
    const identifier = target.complaint_code || target.id;
    setDeleting(true);
    setActionFeedback(null);
    try {
      const res = await fetch(`${API_BASE}/citizen/complaints/${encodeURIComponent(identifier)}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (!res.ok) {
        setActionFeedback({
          type: 'error',
          message: data.error || `Failed to delete complaint ${target.complaint_code || identifier}.`
        });
      } else {
        // Immediate UI update: remove from local complaints state
        setComplaints(prev => prev.filter(c => c.id !== target.id && c.complaint_code !== target.complaint_code));
        setActionFeedback({
          type: 'success',
          message: data.message || `Complaint ${target.complaint_code} was successfully deleted.`
        });
        setDeleteConfirmTarget(null);
        // Refresh server lists & notifications
        loadComplaints();
        loadNotifications();
      }
    } catch (err) {
      setActionFeedback({
        type: 'error',
        message: err.message || 'An unexpected error occurred while deleting the complaint.'
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (deleteConfirmTarget) {
      await executeDeleteComplaint(deleteConfirmTarget);
    }
  };

  const handleRequestCancellation = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const target = deleteConfirmTarget;
    if (!target) return;
    const identifier = target.complaint_code || target.id;
    setCancelling(true);
    setActionFeedback(null);
    try {
      const formData = new FormData();
      const combinedReason = cancelNotes.trim()
        ? `${cancelReasonCategory}: ${cancelNotes.trim()}`
        : cancelReasonCategory;
      formData.append('reason', combinedReason);
      formData.append('notes', cancelNotes.trim());
      if (cancelProofFile) {
        formData.append('proof', cancelProofFile);
      }

      const res = await fetch(`${API_BASE}/citizen/complaints/${encodeURIComponent(identifier)}/cancel-request`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`
        },
        body: formData
      });
      const data = await res.json();
      if (!res.ok) {
        setActionFeedback({
          type: 'error',
          message: data.error || `Failed to submit cancellation request for ${target.complaint_code || identifier}.`
        });
      } else {
        setActionFeedback({
          type: 'success',
          message: data.message || `Complaint ${target.complaint_code} was successfully cancelled.`
        });
        setDeleteConfirmTarget(null);
        loadComplaints();
        loadNotifications();
      }
    } catch (err) {
      setActionFeedback({
        type: 'error',
        message: err.message || 'An unexpected error occurred while requesting cancellation.'
      });
    } finally {
      setCancelling(false);
    }
  };

  // Programmatic delete handler with exact confirm prompt
  const handleDelete = async (id, code) => {
    if (window.confirm('Are you sure you want to delete this complaint?')) {
      const target = complaints.find(c => c.id === id || c.complaint_code === code) || { id, complaint_code: code };
      await executeDeleteComplaint(target);
    }
  };

  // Open Worker Rating Modal & Load Eligibility
  const openReviewModal = async (complaint) => {
    setReviewComplaint(complaint);
    setShowReviewModal(true);
    setLoadingEligibility(true);
    setOverallComplaintReview('');
    setReviewPhotoFile(null);
    setReviewPhotoPreview(null);
    setFeedbackSuccessNotice(null);

    try {
      const res = await fetch(`${API_BASE}/citizen/complaints/${complaint.id}/feedback-eligibility`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setEligibilityData(data);

        const initial = {};
        const workers = (data.assigned_workers && data.assigned_workers.length > 0)
          ? data.assigned_workers
          : (complaint.assigned_worker_id ? [{ id: complaint.assigned_worker_id, name: complaint.worker_name || 'Assigned Technician', skills: 'Field Crew' }] : []);

        workers.forEach((w) => {
          const existing = (data.existing_feedback || []).find(f => f.worker_id === w.id);
          if (existing) {
            initial[w.id] = {
              overall_rating: existing.overall_rating || 5,
              behaviour_rating: existing.behaviour_rating || 5,
              response_time_rating: existing.response_time_rating || 5,
              work_quality_rating: existing.work_quality_rating || 5,
              professionalism_rating: existing.professionalism_rating || 5,
              resolution_rating: existing.resolution_rating || 5,
              comments: existing.comments || '',
              sentiment: existing.sentiment || (existing.overall_rating >= 4 ? 'Positive' : existing.overall_rating === 3 ? 'Neutral' : 'Negative'),
              isExisting: true
            };
          } else {
            initial[w.id] = {
              overall_rating: 5,
              behaviour_rating: 5,
              response_time_rating: 5,
              work_quality_rating: 5,
              professionalism_rating: 5,
              resolution_rating: 5,
              comments: '',
              sentiment: 'Positive',
              isExisting: false
            };
          }
        });

        setWorkerRatings(initial);
      }
    } catch (err) {
      console.error('Error loading feedback eligibility:', err);
    } finally {
      setLoadingEligibility(false);
    }
  };

  const getStarLabel = (score) => {
    switch (score) {
      case 5: return '5 Stars – Excellent';
      case 4: return '4 Stars – Good';
      case 3: return '3 Stars – Average';
      case 2: return '2 Stars – Poor';
      case 1: return '1 Star – Very Poor';
      default: return `${score} Stars`;
    }
  };

  const updateWorkerRatingField = (workerId, field, value) => {
    setWorkerRatings(prev => {
      const current = prev[workerId] || {
        overall_rating: 5,
        behaviour_rating: 5,
        response_time_rating: 5,
        work_quality_rating: 5,
        professionalism_rating: 5,
        resolution_rating: 5,
        comments: '',
        sentiment: 'Positive'
      };
      const updated = { ...current, [field]: value };
      if (field === 'overall_rating' && !current.userSelectedSentiment) {
        updated.sentiment = value >= 4 ? 'Positive' : value === 3 ? 'Neutral' : 'Negative';
      }
      return { ...prev, [workerId]: updated };
    });
  };

  // Submit Feedback
  const handleSubmitFeedback = async (e) => {
    e.preventDefault();
    if (!reviewComplaint) return;

    const workers = (eligibilityData?.assigned_workers && eligibilityData.assigned_workers.length > 0)
      ? eligibilityData.assigned_workers
      : (reviewComplaint.assigned_worker_id ? [{ id: reviewComplaint.assigned_worker_id }] : []);

    const ratingsToSubmit = workers
      .filter(w => !workerRatings[w.id]?.isExisting)
      .map(w => ({
        worker_id: w.id,
        overall_rating: workerRatings[w.id]?.overall_rating || 5,
        behaviour_rating: workerRatings[w.id]?.behaviour_rating || 5,
        response_time_rating: workerRatings[w.id]?.response_time_rating || 5,
        work_quality_rating: workerRatings[w.id]?.work_quality_rating || 5,
        professionalism_rating: workerRatings[w.id]?.professionalism_rating || 5,
        resolution_rating: workerRatings[w.id]?.resolution_rating || 5,
        comments: workerRatings[w.id]?.comments || '',
        sentiment: workerRatings[w.id]?.sentiment || 'Positive'
      }));

    if (ratingsToSubmit.length === 0) {
      alert('All assigned workers have already been rated for this complaint.');
      return;
    }

    setReviewSubmitting(true);
    try {
      let res;
      if (reviewPhotoFile) {
        const formData = new FormData();
        formData.append('worker_ratings', JSON.stringify(ratingsToSubmit));
        if (overallComplaintReview.trim()) formData.append('overall_comment', overallComplaintReview.trim());
        formData.append('photo', reviewPhotoFile);

        res = await fetch(`${API_BASE}/citizen/complaints/${reviewComplaint.id}/feedback`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData
        });
      } else {
        res = await fetch(`${API_BASE}/citizen/complaints/${reviewComplaint.id}/feedback`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            worker_ratings: ratingsToSubmit,
            overall_comment: overallComplaintReview.trim() || undefined
          })
        });
      }

      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'Failed to record rating');
      } else {
        setFeedbackSuccessNotice('Thank you! Your feedback and ratings for the municipal crew have been recorded permanently.');
        setTimeout(() => {
          setShowReviewModal(false);
          setReviewComplaint(null);
          setFeedbackSuccessNotice(null);
          loadComplaints();
        }, 1800);
      }
    } catch (err) {
      alert('Network error submitting feedback');
    } finally {
      setReviewSubmitting(false);
    }
  };

  // Metrics
  const totalCount = complaints.length;
  const submittedCount = complaints.filter(c => ['Submitted', 'Under Review'].includes(c.status)).length;
  const inProgressCount = complaints.filter(c => ['Assigned', 'In Progress'].includes(c.status)).length;
  const awaitingCount = complaints.filter(c => c.status === 'Awaiting Verification').length;
  const resolvedCount = complaints.filter(c => c.status === 'Resolved').length;

  const getStatusBadge = (status) => {
    switch (status) {
      case 'Submitted':
        return <span className="inline-flex items-center gap-1.5 whitespace-nowrap bg-slate-100 text-slate-700 text-xs font-bold px-2.5 py-1 rounded-full border border-slate-200">Submitted</span>;
      case 'Under Review':
        return <span className="inline-flex items-center gap-1.5 whitespace-nowrap bg-blue-50 text-civicblue text-xs font-bold px-2.5 py-1 rounded-full border border-blue-200">Under Review</span>;
      case 'Assigned':
        return (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap bg-indigo-50 text-indigo-700 text-xs font-bold px-3 py-1 rounded-full border border-indigo-200 shadow-2xs">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-600"></span>
            <span>Crew Assigned</span>
          </span>
        );
      case 'In Progress':
        return (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap bg-amber-50 text-amber-700 text-xs font-bold px-2.5 py-1 rounded-full border border-amber-200 animate-pulse">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-600"></span>
            <span>In Progress</span>
          </span>
        );
      case 'Blocked':
        return (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap bg-red-100 text-red-800 text-xs font-bold px-2.5 py-1 rounded-full border border-red-300">
            <span className="w-1.5 h-1.5 rounded-full bg-red-600"></span>
            <span>⛔ Blocked</span>
          </span>
        );
      case 'Cancelled':
        return (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap bg-slate-100 text-slate-700 text-xs font-bold px-2.5 py-1 rounded-full border border-slate-300">
            <span>🚫 Cancelled</span>
          </span>
        );
      case 'Awaiting Verification':
        return <span className="inline-flex items-center gap-1.5 whitespace-nowrap bg-purple-50 text-violetaccent text-xs font-bold px-2.5 py-1 rounded-full border border-purple-200">Awaiting Verification</span>;
      case 'Resolved':
        return <span className="inline-flex items-center gap-1.5 whitespace-nowrap bg-emerald-50 text-emerald-700 text-xs font-bold px-2.5 py-1 rounded-full border border-emerald-200">✓ Resolved</span>;
      case 'Rejected':
        return <span className="inline-flex items-center gap-1.5 whitespace-nowrap bg-rose-50 text-rose-700 text-xs font-bold px-2.5 py-1 rounded-full border border-rose-200">Rejected</span>;
      default:
        return <span className="inline-flex items-center gap-1.5 whitespace-nowrap bg-gray-100 text-gray-700 text-xs font-bold px-2.5 py-1 rounded-full">{status}</span>;
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F8FD] flex flex-col">
      
      {/* Top Banner Header */}
      <div className="bg-white border-b border-slate-200 sticky top-20 z-30 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-tealaccent text-white flex items-center justify-center font-bold shadow-sm">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            </div>
            <div>
              <h1 className="text-xl font-bold text-deepnavy leading-tight">
                Citizen Portal: My Complaints
              </h1>
              <p className="text-xs text-mutedtext">
                Welcome back, {user?.name}. Real-time tracking of issues in your community.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <NotificationBell
              tone="light"
              refreshTrigger={notifRefresh}
              onNotificationClick={openDetails}
            />
            <button
              id="btn-report-civic-issue-header"
              onClick={() => setShowNewModal(true)}
              className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-tealaccent to-emerald-500 hover:from-teal-600 hover:to-emerald-600 text-white font-bold text-sm shadow-md hover:shadow-lg transition-all flex items-center gap-2 cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
              </svg>
              <span>Report a Civic Issue</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full flex-grow">
        
        {/* Metric Cards Row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mb-8">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
            <div className="text-xs font-bold uppercase tracking-wider text-mutedtext">Total Reports</div>
            <div className="text-3xl font-extrabold text-deepnavy mt-1">{totalCount}</div>
            <div className="text-[11px] text-mutedtext mt-1">Logged by your account</div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-blue-100 shadow-xs">
            <div className="text-xs font-bold uppercase tracking-wider text-civicblue">Under Review</div>
            <div className="text-3xl font-extrabold text-civicblue mt-1">{submittedCount}</div>
            <div className="text-[11px] text-mutedtext mt-1">Pending dept allocation</div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-amber-100 shadow-xs">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-600">In Progress</div>
            <div className="text-3xl font-extrabold text-amber-600 mt-1">{inProgressCount}</div>
            <div className="text-[11px] text-mutedtext mt-1">Field crew on-site</div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-xs">
            <div className="text-xs font-bold uppercase tracking-wider text-violetaccent">Verification</div>
            <div className="text-3xl font-extrabold text-violetaccent mt-1">{awaitingCount}</div>
            <div className="text-[11px] text-mutedtext mt-1">Evidence submitted</div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-emerald-100 shadow-xs">
            <div className="text-xs font-bold uppercase tracking-wider text-tealaccent">Verified Solved</div>
            <div className="text-3xl font-extrabold text-tealaccent mt-1">{resolvedCount}</div>
            <div className="text-[11px] text-mutedtext mt-1">Completed & verified</div>
          </div>
        </div>

        {/* Action Feedback Banner (Success / Error) */}
        {actionFeedback && (
          <div
            id="action-feedback-banner"
            className={`mb-6 p-4 rounded-2xl flex items-center justify-between border shadow-xs transition-all ${
              actionFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="text-xl">
                {actionFeedback.type === 'success' ? '✓' : '⚠️'}
              </span>
              <p className="text-sm font-semibold">{actionFeedback.message}</p>
            </div>
            <button
              onClick={() => setActionFeedback(null)}
              className="text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg hover:bg-black/5 transition-colors"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Filters and Controls */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs mb-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-center">
            
            {/* Search */}
            <div className="lg:col-span-4">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                Search
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') loadComplaints(); }}
                  placeholder="Search code (CF-1001), title, location..."
                  className="w-full pl-3.5 pr-9 py-2 text-sm rounded-xl border border-slate-300 focus:ring-2 focus:ring-tealaccent focus:border-tealaccent"
                />
                <button
                  onClick={loadComplaints}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-tealaccent text-sm cursor-pointer"
                >
                  🔍
                </button>
              </div>
            </div>

            {/* Category Filter */}
            <div className="lg:col-span-3">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                Category
              </label>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:ring-2 focus:ring-tealaccent bg-white"
              >
                <option value="All Categories">All Categories</option>
                {categories.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            {/* Status Filter */}
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                Status
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:ring-2 focus:ring-tealaccent bg-white"
              >
                <option value="All Statuses">All Statuses</option>
                <option value="Submitted">Submitted</option>
                <option value="Under Review">Under Review</option>
                <option value="Assigned">Assigned</option>
                <option value="In Progress">In Progress</option>
                <option value="Blocked">Blocked / On Hold</option>
                <option value="Awaiting Verification">Awaiting Verification</option>
                <option value="Resolved">Resolved</option>
                <option value="Cancelled">Cancelled</option>
                <option value="Rejected">Rejected</option>
              </select>
            </div>

            {/* Sort Order (Strict FCFS Supported) */}
            <div className="lg:col-span-3">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-mutedtext mb-1">
                Sort Order (FCFS)
              </label>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:ring-2 focus:ring-tealaccent bg-white font-medium"
              >
                <option value="newest">Newest First</option>
                <option value="fcfs">First-Come-First-Served (Oldest First)</option>
                <option value="priority">Highest Priority First</option>
                <option value="deadline">Nearest Resolution Deadline</option>
              </select>
            </div>

          </div>
        </div>

        {/* Complaints Data Table */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          
          <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
            <h2 className="font-bold text-sm text-deepnavy uppercase tracking-wider">
              My Registered Issues ({complaints.length})
            </h2>
            <button
              onClick={loadComplaints}
              className="text-xs text-civicblue hover:underline font-semibold flex items-center gap-1"
            >
              <span>↻ Refresh Queue</span>
            </button>
          </div>

          {loading ? (
            <div className="p-12 text-center text-mutedtext">
              <div className="w-8 h-8 border-4 border-tealaccent border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
              <span>Loading your complaints...</span>
            </div>
          ) : complaints.length === 0 ? (
            /* Attractive Clean Empty State */
            <div className="p-16 text-center">
              <div className="w-16 h-16 rounded-full bg-emerald-50 text-tealaccent flex items-center justify-center mx-auto mb-4 text-2xl">
                🏛️
              </div>
              <h3 className="text-lg font-bold text-deepnavy">You haven't submitted any complaints yet.</h3>
              <p className="text-sm text-mutedtext max-w-md mx-auto mt-1 mb-6">
                Submit your first complaint to get started. Spot a pothole, leaking pipe, or dark street? Report it directly to municipal teams.
              </p>
              <button
                id="btn-report-new-issue-empty"
                onClick={() => setShowNewModal(true)}
                className="py-2.5 px-6 rounded-xl bg-tealaccent hover:bg-emerald-600 text-white font-bold text-sm shadow-md transition-all cursor-pointer"
              >
                + Report New Issue
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-mutedtext">
                    <th className="py-3 px-4 whitespace-nowrap">Complaint ID</th>
                    <th className="py-3 px-4 whitespace-nowrap">Category & Priority</th>
                    <th className="py-3 px-4 min-w-[240px] max-w-[340px]">Title & Location</th>
                    <th className="py-3 px-4 whitespace-nowrap min-w-[140px]">Status</th>
                    <th className="py-3 px-4 whitespace-nowrap">Submitted Date</th>
                    <th className="py-3 px-4 whitespace-nowrap">Target Deadline</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {complaints.map((c) => (
                    <tr key={c.id} className="hover:bg-blue-50/30 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-civicblue whitespace-nowrap align-top">
                        {c.complaint_code}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap align-top">
                        <div className="font-semibold text-deepnavy text-xs">{c.category}</div>
                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                          <span className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            c.priority === 'Critical' ? 'bg-red-100 text-red-800' :
                            c.priority === 'High' ? 'bg-orange-100 text-orange-800' :
                            c.priority === 'Medium' ? 'bg-amber-100 text-amber-800' :
                            'bg-slate-100 text-slate-800'
                          }`}>
                            {c.priority} Priority
                          </span>
                          {c.department_name && (
                            <span className="text-[10px] font-semibold text-civicblue bg-blue-50 border border-blue-200/60 px-1.5 py-0.5 rounded">
                              {c.department_name}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 min-w-[240px] max-w-[340px] align-top">
                        <div className="font-bold text-maintext leading-snug">{c.title}</div>
                        {c.latitude && c.longitude ? (
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                              `${c.location || ''} ${c.latitude},${c.longitude}`.trim()
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-teal-700 hover:text-teal-950 hover:underline flex items-start gap-1.5 mt-1 cursor-pointer"
                            title="Open direct pin on Google Maps"
                          >
                            <span className="shrink-0 text-xs mt-0.5">📍</span>
                            <span className="leading-relaxed break-words">{c.location}</span>
                            <span className="text-[10px] shrink-0 font-normal mt-0.5">↗</span>
                          </a>
                        ) : (
                          <div className="text-xs text-mutedtext flex items-start gap-1.5 mt-1">
                            <span className="shrink-0 text-xs mt-0.5">📍</span>
                            <span className="leading-relaxed break-words">{c.location}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap align-top min-w-[140px]">
                        {getStatusBadge(c.status)}
                        {c.is_overdue === 1 && (
                          <span className="block mt-1 text-[10px] font-bold text-red-600 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded w-max">
                            ⚠️ Overdue SLA
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap align-top">
                        {c.formatted_submitted || c.created_at}
                      </td>
                      <td className="py-3.5 px-4 text-xs whitespace-nowrap align-top">
                        {c.formatted_deadline || 'Awaiting Admin Review'}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap align-top">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => openDetails(c.id)}
                            className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-civicblue font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
                          >
                            View Details
                          </button>
                          
                          {c.status === 'Resolved' && (
                            <button
                              id={`rate-btn-${c.complaint_code}`}
                              onClick={() => openReviewModal(c)}
                              className={`px-3 py-1.5 rounded-lg font-semibold text-xs transition-all inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-2xs ${
                                c.citizen_rating
                                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300'
                                  : 'bg-gradient-to-r from-tealaccent to-emerald-600 hover:from-tealaccent/90 hover:to-emerald-700 text-white font-bold shadow-xs'
                              }`}
                              title={c.citizen_rating ? `Rated ★ ${c.citizen_rating}/5` : 'Rate Your Experience with municipal technicians'}
                              aria-label={`Rate experience for complaint ${c.complaint_code}`}
                            >
                              <span>{c.citizen_rating ? `Rated ★ ${c.citizen_rating}` : '⭐ Rate Your Experience'}</span>
                            </button>
                          )}

                          <button
                            id={`delete-btn-${c.complaint_code}`}
                            onClick={() => promptDelete(c)}
                            className="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 hover:text-red-700 font-semibold text-xs transition-colors inline-flex items-center gap-1.5 border border-red-200 shadow-2xs hover:shadow-xs cursor-pointer whitespace-nowrap"
                            title="Delete this complaint"
                            aria-label={`Delete complaint ${c.complaint_code}`}
                          >
                            <svg className="w-3.5 h-3.5 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

        </div>

      </div>

      {/* ======================================================== */}
      {/* MODAL 1: REPORT A CIVIC ISSUE                            */}
      {/* ======================================================== */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden my-8 animate-fade-in">
            
            <div className="p-6 bg-gradient-to-r from-tealaccent to-emerald-500 text-white flex justify-between items-center">
              <div>
                <h3 className="text-xl font-bold">Report a Civic Issue</h3>
                <p className="text-xs text-emerald-100 mt-0.5">
                  Submissions are routed directly to the responsible municipal department.
                </p>
              </div>
              <button 
                onClick={handleCloseNewModal}
                className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitComplaint} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                  {formError}
                </div>
              )}

              {formSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                  {formSuccess}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Issue Category *
                </label>
                <select
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-tealaccent bg-white"
                >
                  {categories.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Issue Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Deep crater pothole near metro pillar 42"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-tealaccent"
                />
              </div>

              {/* Location Hierarchy: State -> District -> City -> Street (All Recommendation Selected) */}
              <div ref={locationHierarchyContainerRef} className="space-y-3 p-4 rounded-2xl bg-slate-50/80 border border-slate-200">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy">
                    Incident Location * (State, District, City & Street)
                  </label>
                  {isStreetVerified && isCityVerified && isDistrictVerified && isStateVerified ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 shadow-2xs">
                      <span>✓</span>
                      <span>Verified Address</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                      <span>⚠️</span>
                      <span>Select Recommendations</span>
                    </span>
                  )}
                </div>

                {/* Row 1: State & District */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* 1. State */}
                  <div className="relative">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      1. State *
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        placeholder="Select State..."
                        value={locState}
                        onChange={(e) => {
                          setLocState(e.target.value);
                          setIsStateVerified(false);
                          setShowStateDropdown(true);
                        }}
                        onFocus={() => setShowStateDropdown(true)}
                        className={`w-full px-3 py-2 text-xs rounded-xl border bg-white shadow-2xs ${
                          isStateVerified ? 'border-emerald-300 font-semibold text-emerald-800' : 'border-slate-300'
                        }`}
                      />
                      {locState && (
                        <button
                          type="button"
                          onClick={() => { setLocState(''); setIsStateVerified(false); setShowStateDropdown(true); }}
                          className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 text-xs"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                    {showStateDropdown && (
                      <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-white rounded-xl shadow-xl border border-slate-200 max-h-48 overflow-y-auto divide-y divide-slate-100">
                        {(stateList.length > 0 ? stateList : ['Tamil Nadu', 'Kerala', 'Karnataka', 'Andhra Pradesh', 'Maharashtra', 'Delhi'])
                          .filter(s => !locState || s.toLowerCase().includes(locState.toLowerCase()))
                          .map((s, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => handleSelectState(s)}
                              className="w-full text-left px-3 py-2 text-xs hover:bg-teal-50 flex items-center justify-between cursor-pointer"
                            >
                              <span>{s}</span>
                              {locState === s && <span className="text-emerald-600 font-bold">✓</span>}
                            </button>
                          ))}
                      </div>
                    )}
                  </div>

                  {/* 2. District */}
                  <div className="relative">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      2. District *
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        placeholder={locState ? `Select District in ${locState}` : 'Choose State First'}
                        disabled={!locState}
                        value={locDistrict}
                        onChange={(e) => {
                          setLocDistrict(e.target.value);
                          setIsDistrictVerified(false);
                          setShowDistrictDropdown(true);
                        }}
                        onFocus={() => setShowDistrictDropdown(true)}
                        className={`w-full px-3 py-2 text-xs rounded-xl border bg-white shadow-2xs disabled:bg-slate-100 ${
                          isDistrictVerified ? 'border-emerald-300 font-semibold text-emerald-800' : 'border-slate-300'
                        }`}
                      />
                      {locDistrict && (
                        <button
                          type="button"
                          onClick={() => { setLocDistrict(''); setIsDistrictVerified(false); setShowDistrictDropdown(true); }}
                          className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 text-xs"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                    {showDistrictDropdown && locState && (
                      <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-white rounded-xl shadow-xl border border-slate-200 max-h-48 overflow-y-auto divide-y divide-slate-100">
                        {districtList
                          .filter(d => !locDistrict || d.toLowerCase().includes(locDistrict.toLowerCase()))
                          .map((d, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => handleSelectDistrict(d)}
                              className="w-full text-left px-3 py-2 text-xs hover:bg-teal-50 flex items-center justify-between cursor-pointer"
                            >
                              <span>{d}</span>
                              {locDistrict === d && <span className="text-emerald-600 font-bold">✓</span>}
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Row 2: City / Town / Area (Filtered by District) */}
                <div className="relative">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    3. City / Town / Area * (in {locDistrict || 'Selected District'})
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      placeholder={locDistrict ? `Select or search City / Town in ${locDistrict}...` : 'Choose District First'}
                      disabled={!locDistrict}
                      value={locCity}
                      onChange={(e) => {
                        setLocCity(e.target.value);
                        setIsCityVerified(false);
                        setShowCityDropdown(true);
                      }}
                      onFocus={() => setShowCityDropdown(true)}
                      className={`w-full px-3.5 py-2 text-xs rounded-xl border bg-white shadow-2xs disabled:bg-slate-100 ${
                        isCityVerified ? 'border-emerald-300 font-semibold text-emerald-800' : 'border-slate-300'
                      }`}
                    />
                    {locCity && (
                      <button
                        type="button"
                        onClick={() => { setLocCity(''); setIsCityVerified(false); setShowCityDropdown(true); }}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 text-xs"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  {showCityDropdown && locDistrict && (
                    <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-white rounded-xl shadow-xl border border-slate-200 max-h-48 overflow-y-auto divide-y divide-slate-100">
                      {cityList
                        .filter(c => !locCity || c.toLowerCase().includes(locCity.toLowerCase()))
                        .map((c, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handleSelectCity(c)}
                            className="w-full text-left px-3.5 py-2 text-xs hover:bg-teal-50 flex items-center justify-between cursor-pointer"
                          >
                            <span className="font-medium text-slate-800">{c}</span>
                            {locCity === c && <span className="text-emerald-600 font-bold">✓ Selected</span>}
                          </button>
                        ))}
                    </div>
                  )}
                </div>

                {/* Row 3: Street / Locality / Nagar (DEDICATED FULL-WIDTH LONG INPUT BOX) */}
                <div ref={streetContainerRef} className="relative w-full pt-1">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-deepnavy">
                      4. Street / Locality / Nagar * (All Streets strictly in {locCity || locDistrict || 'Selected Area'})
                    </label>
                    {isStreetVerified ? (
                      <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                        ✓ Street Matched
                      </span>
                    ) : (
                      <span className="text-[11px] text-mutedtext">
                        Type to search real streets in {locCity || locDistrict || 'selected city'}
                      </span>
                    )}
                  </div>

                  <div className="relative w-full">
                    <input
                      type="text"
                      placeholder={
                        locDistrict
                          ? `Type street, nagar, road, or colony in ${locCity || locDistrict} (e.g. muthtamil nagar, 80 feet road)...`
                          : 'Please choose District and City first'
                      }
                      disabled={!locDistrict}
                      value={locStreet}
                      onChange={(e) => handleStreetInputChange(e.target.value)}
                      onFocus={() => {
                        if (streetSuggestions.length > 0) setShowStreetDropdown(true);
                      }}
                      className={`w-full pl-9 pr-9 py-2.5 text-sm rounded-xl border bg-white shadow-xs transition-all ${
                        isStreetVerified
                          ? 'border-emerald-400 bg-emerald-50/20 font-semibold text-emerald-900 ring-1 ring-emerald-300'
                          : 'border-slate-300 hover:border-slate-400 focus:border-tealaccent focus:ring-2 focus:ring-tealaccent/20'
                      } disabled:bg-slate-100 disabled:cursor-not-allowed`}
                    />
                    <div className="absolute left-3 top-3 pointer-events-none text-slate-400 text-sm">
                      {isSearchingStreets ? (
                        <svg className="animate-spin h-4 w-4 text-tealaccent" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                      ) : (
                        <span>🛣️</span>
                      )}
                    </div>
                    {locStreet && (
                      <button
                        type="button"
                        onClick={() => { setLocStreet(''); setIsStreetVerified(false); }}
                        className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 text-sm cursor-pointer"
                        title="Clear street input"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  {/* Recommendation Dropdown - Spacious, Clear, Full Width, Full Address Readable */}
                  {showStreetDropdown && (
                    <div className="absolute z-50 left-0 right-0 top-full mt-1.5 bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-64 overflow-y-auto divide-y divide-slate-100">
                      {isSearchingStreets && streetSuggestions.length === 0 && (
                        <div className="p-4 text-center text-xs text-mutedtext flex items-center justify-center gap-2">
                          <svg className="animate-spin h-4 w-4 text-tealaccent" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                          </svg>
                          <span>Searching all streets in {locCity || locDistrict}...</span>
                        </div>
                      )}
                      {streetSuggestions.map((item, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSelectStreetSuggestion(item)}
                          className="w-full text-left p-3 hover:bg-teal-50 flex items-start gap-3 cursor-pointer group transition-colors"
                        >
                          <span className="text-base text-tealaccent mt-0.5 shrink-0">📍</span>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-bold text-deepnavy group-hover:text-tealaccent break-words">
                              {item.name}
                            </div>
                            <div className="text-xs text-slate-600 break-words mt-0.5 leading-snug">
                              {item.display_name}
                            </div>
                            {item.city && (
                              <div className="text-[11px] text-teal-700 font-semibold mt-1">
                                📌 {item.city}, {item.district}
                              </div>
                            )}
                          </div>
                          <span className="shrink-0 text-xs font-bold px-2.5 py-1 rounded-lg bg-tealaccent text-white shadow-2xs group-hover:bg-emerald-600 transition-colors">
                            Select Street
                          </span>
                        </button>
                      ))}
                      {!isSearchingStreets && streetSuggestions.length === 0 && locStreet && locStreet.length >= 2 && (
                        <div className="p-4 text-center text-xs text-amber-800 bg-amber-50 rounded-b-2xl">
                          No matching street found in <strong>{locCity || locDistrict}</strong> for "{locStreet}". Try typing part of the street, nagar, or road name.
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Full Verified Address Display Box with Direct Google Maps View Link */}
                {isStreetVerified && formData.location && (
                  <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs shadow-2xs space-y-2 animate-fade-in">
                    <div className="flex items-start gap-2">
                      <span className="text-emerald-600 font-bold text-base leading-none mt-0.5 shrink-0">✓</span>
                      <div className="flex-1 break-words">
                        <span className="font-bold text-emerald-950">Full Verified Address: </span>
                        <span className="text-emerald-900 font-medium">{formData.location}</span>
                      </div>
                    </div>
                    {formData.latitude && formData.longitude && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-200/70 text-[11px]">
                        <span className="text-emerald-700 font-mono">
                          Exact Coordinates: {parseFloat(formData.latitude).toFixed(5)}, {parseFloat(formData.longitude).toFixed(5)}
                        </span>
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(formData.location)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-teal-800 hover:text-teal-950 hover:underline bg-white px-3 py-1 rounded-lg border border-emerald-300 shadow-2xs transition-all hover:scale-102 cursor-pointer"
                          title="Open exact street address on Google Maps"
                        >
                          <span>🗺️</span>
                          <span>View Direct Pin on Google Maps</span>
                          <span className="text-[10px]">↗</span>
                        </a>
                      </div>
                    )}
                  </div>
                )}

                {/* Validation Notice when any tier is unselected */}
                {(!isStateVerified || !isDistrictVerified || !isCityVerified || !isStreetVerified) && (
                  <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-1.5">
                    <span className="text-amber-600 font-bold shrink-0">⚠️</span>
                    <span>
                      Please select <strong>State</strong>, <strong>District</strong>, <strong>City</strong>, and <strong>Street</strong> from the recommendations above.
                    </span>
                  </div>
                )}

                {/* GPS Controls Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/60">
                  <button
                    type="button"
                    id="btn-use-current-location"
                    onClick={handleDetectCurrentLocation}
                    disabled={locating || isLiveTracking}
                    className="px-3.5 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold border border-teal-200 flex items-center gap-1.5 transition-colors shadow-2xs hover:shadow-xs disabled:opacity-50 cursor-pointer"
                  >
                    {locating ? (
                      <>
                        <svg className="animate-spin h-3.5 w-3.5 text-teal-700" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        <span>Detecting GPS Location...</span>
                      </>
                    ) : (
                      <>
                        <span>📍</span>
                        <span>Auto-Fill with My Current GPS Location</span>
                      </>
                    )}
                  </button>

                  {detectedCoords && (
                    <button
                      type="button"
                      onClick={handleClearGps}
                      className="text-[11px] text-slate-500 hover:text-slate-700 underline cursor-pointer"
                    >
                      Reset Location
                    </button>
                  )}
                </div>

                {locationSuccess && !locationError && !locating && (
                  <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-1.5">
                    <span className="text-emerald-600 font-bold">✓</span>
                    <span>GPS location resolved and matched to State, District, City, and Street.</span>
                  </div>
                )}
                {locationError && (
                  <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-1.5">
                    <span className="text-amber-600 font-bold">⚠️</span>
                    <span>{locationError}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                  Description & Details
                </label>
                <textarea
                  rows="3"
                  placeholder="Describe the severity, traffic risk, duration, or specific instructions for the repair team..."
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-tealaccent"
                ></textarea>
              </div>

              {/* Photo Evidence Upload Box (Up to 5 images) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy">
                    Photo Evidence (Optional, Up to 5)
                  </label>
                  <span className={`text-[11px] font-bold ${
                    photoPreviews.length >= 5 ? 'text-amber-600' : 'text-tealaccent'
                  }`}>
                    {photoPreviews.length} / 5 Photos Attached
                  </span>
                </div>

                {/* Previews Grid */}
                {photoPreviews.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 mb-3">
                    {photoPreviews.map((previewUrl, idx) => (
                      <div key={idx} className="relative group rounded-xl overflow-hidden border border-slate-200 aspect-square bg-slate-100 shadow-2xs">
                        <img
                          src={previewUrl}
                          alt={`Attachment ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(idx)}
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center text-[10px] font-bold shadow-sm transition-transform hover:scale-110 cursor-pointer"
                          title="Remove photo"
                        >
                          ✕
                        </button>
                        <span className="absolute bottom-1 left-1 bg-black/60 text-white text-[9px] font-bold px-1 py-0.5 rounded">
                          #{idx + 1}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Upload Button / Dropzone (if less than 5) */}
                {photoPreviews.length < 5 ? (
                  <label className="border-2 border-dashed border-slate-300 hover:border-tealaccent rounded-2xl p-4 flex flex-col items-center justify-center cursor-pointer bg-slate-50 hover:bg-teal-50/20 transition-all">
                    <svg className="w-7 h-7 text-slate-400 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                    <span className="text-xs font-bold text-tealaccent">
                      {photoPreviews.length === 0 ? 'Click to select up to 5 photos' : `+ Add more photos (${5 - photoPreviews.length} remaining)`}
                    </span>
                    <span className="text-[11px] text-mutedtext mt-0.5">JPEG, PNG, WebP up to 10MB each</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handlePhotosChange}
                      className="hidden"
                    />
                  </label>
                ) : (
                  <div className="p-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs text-center font-medium">
                    Maximum limit of 5 photos reached. Remove a photo above if you wish to replace it.
                  </div>
                )}
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={handleCloseNewModal}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 rounded-xl bg-tealaccent hover:bg-emerald-600 text-white text-sm font-bold shadow-md disabled:opacity-50"
                >
                  {submitting ? 'Submitting to Municipal Queue...' : 'Submit Complaint'}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 2: COMPLAINT DETAILS & AUDIT TIMELINE              */}
      {/* ======================================================== */}
      {selectedComplaint && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden my-8 animate-fade-in max-h-[90vh] flex flex-col">
            
            <div className="p-6 bg-[#102B4E] text-white flex justify-between items-center">
              <div>
                <div className="text-xs text-brightblue font-mono font-bold">
                  {selectedComplaint.complaint_code}
                </div>
                <h3 className="text-xl font-bold mt-0.5">{selectedComplaint.title}</h3>
              </div>
              <button 
                onClick={() => setSelectedComplaint(null)}
                className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white text-sm"
              >
                ✕
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 flex-grow">
              
              {/* Meta Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
                <div>
                  <span className="text-mutedtext block">Category</span>
                  <span className="font-bold text-deepnavy">{selectedComplaint.category}</span>
                </div>
                <div>
                  <span className="text-mutedtext block">Department</span>
                  <span className="font-bold text-deepnavy">{selectedComplaint.department_name || 'Assigned Sector'}</span>
                </div>
                <div>
                  <span className="text-mutedtext block">Status</span>
                  <div className="mt-0.5">{getStatusBadge(selectedComplaint.status)}</div>
                </div>
                <div>
                  <span className="text-mutedtext block">Assigned Crew</span>
                  <span className="font-bold text-deepnavy">{selectedComplaint.worker_name || 'Unassigned'}</span>
                </div>
              </div>

              {/* Blocked or Cancelled Notice Alert */}
              {selectedComplaint.status === 'Blocked' && (
                <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-950">
                  <div className="font-bold flex items-center gap-2 text-red-700 text-sm">
                    <span>⛔</span>
                    <span>Field Operation Blocked / On Hold</span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-800 leading-relaxed">
                    <strong>Reported Reason:</strong> {selectedComplaint.blocked_reason || 'Site obstruction / fake complaint reported by technician.'}
                  </p>
                </div>
              )}

              {selectedComplaint.status === 'Cancelled' && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                  <div className="font-bold flex items-center gap-2 text-amber-800 text-sm">
                    <span>🚫</span>
                    <span>Complaint Cancelled by Citizen</span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-800 leading-relaxed">
                    <strong>Cancellation Reason:</strong> {selectedComplaint.cancellation_reason || 'Cancelled'}
                  </p>
                  {resolveMediaUrl(selectedComplaint.cancellation_proof_url) && (
                    <div className="mt-2.5">
                      <span className="block font-bold text-amber-900 text-[11px] mb-1">Attached Valid Proof:</span>
                      <a href={resolveMediaUrl(selectedComplaint.cancellation_proof_url)} target="_blank" rel="noopener noreferrer" className="block max-w-xs rounded-xl overflow-hidden border border-amber-300">
                        <img src={resolveMediaUrl(selectedComplaint.cancellation_proof_url)} alt="Cancellation Proof" className="w-full h-36 object-cover" />
                      </a>
                    </div>
                  )}
                </div>
              )}

              {/* Location Card with Map Link */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <span className="text-lg">📍</span>
                    <div>
                      <span className="text-mutedtext block text-[11px] font-bold uppercase tracking-wider">
                        Incident Location / Address
                      </span>
                      <p className="font-semibold text-deepnavy text-sm mt-0.5">
                        {selectedComplaint.location}
                      </p>
                    </div>
                  </div>
                  {/* Direct Map View Button - opens Google Maps to exact pin */}
                  <a
                    href={
                      selectedComplaint.latitude && selectedComplaint.longitude
                        ? `https://www.google.com/maps/search/?api=1&query=${selectedComplaint.latitude},${selectedComplaint.longitude}`
                        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(selectedComplaint.location)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs hover:shadow-xs cursor-pointer"
                    title="Open exact location in Google Maps"
                  >
                    <span>🗺️</span>
                    <span>Map View</span>
                  </a>
                </div>
                {selectedComplaint.location_capture_method === 'GPS' && (
                  <div className="mt-2 pt-2 border-t border-slate-200/60 flex items-center gap-2 text-[11px] text-emerald-700">
                    <span className="font-bold">✓ GPS Captured</span>
                    {selectedComplaint.location_accuracy && (
                      <span className="text-slate-500">• Accuracy: ±{selectedComplaint.location_accuracy}m</span>
                    )}
                  </div>
                )}
                {selectedComplaint.latitude && selectedComplaint.longitude && (
                  <div className="mt-1 text-[11px] text-slate-500 font-mono">
                    Coords: {Number(selectedComplaint.latitude).toFixed(6)}, {Number(selectedComplaint.longitude).toFixed(6)}
                  </div>
                )}
              </div>

              {/* Photos Gallery (Citizen Reported & Field Proof) */}
              <div className="space-y-4">
                {/* Citizen Reported Photos (supports up to 5) */}
                {(() => {
                  const photos = Array.isArray(selectedComplaint.photo_urls) && selectedComplaint.photo_urls.length > 0
                    ? selectedComplaint.photo_urls
                    : (selectedComplaint.photo_url ? [selectedComplaint.photo_url] : []);
                  
                  if (photos.length === 0) return null;

                  return (
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-deepnavy">
                          Citizen Photo Evidence ({photos.length} photo{photos.length > 1 ? 's' : ''}):
                        </span>
                        <span className="text-[11px] text-mutedtext">Click any photo to view full size</span>
                      </div>
                      <div className={`grid gap-3 ${
                        photos.length === 1 ? 'grid-cols-1 max-w-sm' :
                        photos.length === 2 ? 'grid-cols-2' :
                        photos.length === 3 ? 'grid-cols-3' :
                        photos.length === 4 ? 'grid-cols-2 sm:grid-cols-4' :
                        'grid-cols-2 sm:grid-cols-3 md:grid-cols-5'
                      }`}>
                        {photos.map((pUrl, pIdx) => {
                          const resolved = resolveMediaUrl(pUrl);
                          if (!resolved) return null;
                          return (
                            <a
                              key={pIdx}
                              href={resolved}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="group relative rounded-xl overflow-hidden border border-slate-200 shadow-2xs aspect-video sm:aspect-square bg-slate-100 block"
                              title="Click to view full photo in new tab"
                            >
                              <img
                                src={resolved}
                                alt={`Citizen Evidence #${pIdx + 1}`}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                              />
                              <span className="absolute bottom-1 right-1 bg-black/60 text-white text-[10px] font-bold px-1.5 py-0.5 rounded opacity-90">
                                #{pIdx + 1} 🔍
                              </span>
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* Field Technician Resolution Proof */}
                {resolveMediaUrl(selectedComplaint.proof_url) && (
                  <div>
                    <span className="text-xs font-bold text-emerald-700 block mb-1.5">✓ Verified Field Proof:</span>
                    <a
                      href={resolveMediaUrl(selectedComplaint.proof_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block group rounded-xl overflow-hidden border border-emerald-300 shadow-xs max-h-56 bg-slate-50"
                      title="Click to view full resolution proof in new tab"
                    >
                      <img 
                        src={resolveMediaUrl(selectedComplaint.proof_url)} 
                        alt="Resolved Proof" 
                        className="w-full h-44 object-cover group-hover:scale-105 transition-transform duration-200" 
                      />
                    </a>
                    {selectedComplaint.proof_notes && (
                      <p className="text-xs text-slate-600 italic mt-1.5">
                        Technician note: {selectedComplaint.proof_notes}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Timestamps & Deadline Details */}
              <div className="p-4 rounded-xl bg-blue-50/50 border border-blue-100 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-mutedtext">Submitted Date (IST):</span>
                  <span className="font-bold text-deepnavy">{selectedComplaint.formatted_submitted}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-mutedtext">Resolution Deadline (IST):</span>
                  <span className="font-bold text-deepnavy">{selectedComplaint.formatted_deadline}</span>
                </div>
                {selectedComplaint.is_overdue === 1 && (
                  <div className="flex justify-between text-red-600 font-bold">
                    <span>Overdue Duration:</span>
                    <span>{selectedComplaint.overdue_minutes} minutes past confirmed SLA</span>
                  </div>
                )}
              </div>

              {/* Visual Audit Timeline */}
              <div>
                <h4 className="font-bold text-sm text-deepnavy uppercase tracking-wider mb-3">
                  Chronological Audit Trail
                </h4>
                <div className="space-y-3 relative pl-6 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                  {selectedComplaint.timeline?.map((item, idx) => (
                    <div key={idx} className="relative">
                      <span className="absolute -left-6 top-1 w-3 h-3 rounded-full bg-tealaccent border-2 border-white shadow-xs"></span>
                      <div className="text-xs">
                        <span className="font-bold text-deepnavy">{item.action}</span>
                        <span className="text-mutedtext ml-2 text-[11px]">{new Date(item.created_at).toLocaleString('en-IN')}</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">{item.notes}</p>
                    </div>
                  ))}
                </div>
              </div>

            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-between items-center">
              <div>
                <button
                  id={`details-delete-btn-${selectedComplaint.complaint_code}`}
                  onClick={() => {
                    const target = selectedComplaint;
                    setSelectedComplaint(null);
                    promptDelete(target);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs border border-red-200 flex items-center gap-1.5 transition-colors shadow-2xs hover:shadow-xs cursor-pointer"
                  title="Delete this complaint"
                >
                  <svg className="w-4 h-4 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  <span>Delete Complaint</span>
                </button>
              </div>
              <button
                onClick={() => setSelectedComplaint(null)}
                className="px-5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-deepnavy font-bold text-xs cursor-pointer"
              >
                Close
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 3: RATE & REVIEW VERIFIED RESOLUTION               */}
      {/* ======================================================== */}
      {showReviewModal && reviewComplaint && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 p-6 md:p-8 animate-fade-in my-8 max-h-[90vh] overflow-y-auto">
            
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 font-bold text-[11px] border border-emerald-200 mb-1">
                  <span>✓ Complaint Resolved</span>
                </div>
                <h3 className="text-xl font-extrabold text-deepnavy">Rate Your Experience</h3>
                <p className="text-xs text-mutedtext mt-0.5">
                  Complaint <span className="font-mono font-bold text-civicblue">{reviewComplaint.complaint_code}</span>: {reviewComplaint.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowReviewModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center font-bold text-sm transition-colors"
                aria-label="Close review dialog"
              >
                ✕
              </button>
            </div>

            {/* Success Notice Banner */}
            {feedbackSuccessNotice && (
              <div className="mt-4 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-3 animate-fade-in">
                <span className="text-xl">🎉</span>
                <span>{feedbackSuccessNotice}</span>
              </div>
            )}

            {/* Loading State */}
            {loadingEligibility ? (
              <div className="py-12 text-center space-y-3">
                <div className="w-8 h-8 border-3 border-tealaccent border-t-transparent rounded-full animate-spin mx-auto"></div>
                <p className="text-xs text-mutedtext">Retrieving dispatched technician details & resolution audit...</p>
              </div>
            ) : (
              <form onSubmit={handleSubmitFeedback} className="mt-5 space-y-6">
                
                {/* Workers to Rate */}
                {(() => {
                  const assignedWorkers = (eligibilityData?.assigned_workers && eligibilityData.assigned_workers.length > 0)
                    ? eligibilityData.assigned_workers
                    : (reviewComplaint.assigned_worker_id ? [{
                        id: reviewComplaint.assigned_worker_id,
                        name: reviewComplaint.worker_name || 'Dispatched Field Technician',
                        skills: reviewComplaint.worker_skills || 'Municipal Maintenance Crew',
                        department_name: reviewComplaint.department_name
                      }] : []);

                  if (assignedWorkers.length === 0) {
                    return (
                      <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                        No specific field technician record was assigned to this complaint.
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-6">
                      <div className="text-xs font-bold uppercase tracking-wider text-deepnavy">
                        Assigned Municipal Technician{assignedWorkers.length > 1 ? 's' : ''} ({assignedWorkers.length})
                      </div>

                      {assignedWorkers.map((worker) => {
                        const cur = workerRatings[worker.id] || {
                          overall_rating: 5,
                          behaviour_rating: 5,
                          response_time_rating: 5,
                          work_quality_rating: 5,
                          professionalism_rating: 5,
                          resolution_rating: 5,
                          comments: '',
                          sentiment: 'Positive',
                          isExisting: false
                        };

                        const isReadonly = cur.isExisting;

                        return (
                          <div 
                            key={worker.id}
                            className={`p-5 rounded-2xl border transition-all ${
                              isReadonly 
                                ? 'bg-slate-50 border-slate-200' 
                                : 'bg-gradient-to-b from-white to-blue-50/20 border-blue-200 shadow-xs'
                            }`}
                          >
                            {/* Worker Header Card */}
                            <div className="flex items-center justify-between pb-3 border-b border-slate-100 flex-wrap gap-2">
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#102B4E] to-civicblue text-white flex items-center justify-center font-bold text-sm shadow-xs">
                                  {worker.name ? worker.name.charAt(0).toUpperCase() : 'W'}
                                </div>
                                <div>
                                  <div className="font-bold text-sm text-deepnavy">{worker.name}</div>
                                  <div className="text-[11px] text-mutedtext">
                                    {worker.skills || 'Field Technician'} • {worker.department_name || reviewComplaint.department_name || 'Municipal Operations'}
                                  </div>
                                </div>
                              </div>

                              {isReadonly && (
                                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px] border border-emerald-300">
                                  ✓ Previously Rated
                                </span>
                              )}
                            </div>

                            {/* Overall Star Rating */}
                            <div className="mt-4">
                              <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1.5">
                                Overall Satisfaction Rating
                              </label>
                              <div className="flex items-center gap-2 flex-wrap">
                                {[1, 2, 3, 4, 5].map((star) => (
                                  <button
                                    key={star}
                                    type="button"
                                    disabled={isReadonly}
                                    onClick={() => updateWorkerRatingField(worker.id, 'overall_rating', star)}
                                    className={`text-2xl transition-transform ${
                                      star <= cur.overall_rating ? 'text-amber-400 scale-110' : 'text-slate-300'
                                    } ${isReadonly ? 'cursor-default' : 'cursor-pointer hover:scale-125'}`}
                                    title={getStarLabel(star)}
                                  >
                                    ★
                                  </button>
                                ))}
                                <span className="text-xs font-bold text-deepnavy bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg ml-2">
                                  {getStarLabel(cur.overall_rating)}
                                </span>
                              </div>
                            </div>

                            {/* 5 Specific Feedback Categories */}
                            <div className="mt-4 pt-3 border-t border-slate-100 space-y-3">
                              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                Detailed Category Evaluation
                              </div>

                              {[
                                { key: 'behaviour_rating', label: 'Worker Behaviour' },
                                { key: 'response_time_rating', label: 'Response Time' },
                                { key: 'work_quality_rating', label: 'Quality of Work' },
                                { key: 'professionalism_rating', label: 'Professionalism' },
                                { key: 'resolution_rating', label: 'Problem Resolution' }
                              ].map((cat) => (
                                <div key={cat.key} className="flex items-center justify-between gap-2 py-1 text-xs">
                                  <span className="font-medium text-slate-700">{cat.label}</span>
                                  <div className="flex items-center gap-1">
                                    {[1, 2, 3, 4, 5].map((s) => (
                                      <button
                                        key={s}
                                        type="button"
                                        disabled={isReadonly}
                                        onClick={() => updateWorkerRatingField(worker.id, cat.key, s)}
                                        className={`text-lg transition-transform ${
                                          s <= (cur[cat.key] || 5) ? 'text-amber-400' : 'text-slate-200'
                                        } ${isReadonly ? 'cursor-default' : 'cursor-pointer hover:scale-110'}`}
                                        title={`${s} Stars`}
                                      >
                                        ★
                                      </button>
                                    ))}
                                    <span className="text-[11px] font-semibold text-slate-500 w-6 text-right">
                                      {cur[cat.key] || 5}/5
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>

                            {/* Positive / Negative Sentiment Selection */}
                            <div className="mt-4 pt-3 border-t border-slate-100">
                              <label className="block text-[11px] font-bold uppercase tracking-wider text-deepnavy mb-2">
                                Feedback Sentiment
                              </label>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  disabled={isReadonly}
                                  onClick={() => {
                                    updateWorkerRatingField(worker.id, 'sentiment', 'Positive');
                                    updateWorkerRatingField(worker.id, 'userSelectedSentiment', true);
                                  }}
                                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors inline-flex items-center gap-1.5 ${
                                    cur.sentiment === 'Positive'
                                      ? 'bg-emerald-600 text-white shadow-xs'
                                      : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                                  }`}
                                >
                                  <span>👍 Positive Feedback</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isReadonly}
                                  onClick={() => {
                                    updateWorkerRatingField(worker.id, 'sentiment', 'Negative');
                                    updateWorkerRatingField(worker.id, 'userSelectedSentiment', true);
                                  }}
                                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors inline-flex items-center gap-1.5 ${
                                    cur.sentiment === 'Negative'
                                      ? 'bg-red-600 text-white shadow-xs'
                                      : 'bg-red-50 text-red-800 border border-red-200 hover:bg-red-100'
                                  }`}
                                >
                                  <span>⚠️ Needs Improvement</span>
                                </button>
                              </div>
                            </div>

                            {/* Detailed Comments for this Worker */}
                            <div className="mt-4">
                              <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                                Comments on {worker.name}'s Service
                              </label>
                              <textarea
                                rows="2"
                                disabled={isReadonly}
                                value={cur.comments}
                                onChange={(e) => updateWorkerRatingField(worker.id, 'comments', e.target.value)}
                                placeholder={`Share your experience with ${worker.name} (e.g. communication, speed, thoroughness)...`}
                                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-tealaccent bg-white disabled:bg-slate-100"
                              ></textarea>
                            </div>

                          </div>
                        );
                      })}
                    </div>
                  );
                })()}

                {/* Optional Overall Complaint Review Comments */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy">
                    Overall Complaint Resolution Review (Optional)
                  </label>
                  <textarea
                    rows="2"
                    value={overallComplaintReview}
                    onChange={(e) => setOverallComplaintReview(e.target.value)}
                    placeholder="General feedback regarding municipal department coordination, turnaround time, or satisfaction..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-tealaccent bg-white"
                  ></textarea>

                  {/* Optional Photo Attachment */}
                  <div className="pt-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Attach Photo Evidence (Optional)
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files[0];
                        if (file) {
                          setReviewPhotoFile(file);
                          setReviewPhotoPreview(URL.createObjectURL(file));
                        }
                      }}
                      className="text-xs text-slate-500 file:mr-2 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-civicblue hover:file:bg-blue-100"
                    />
                    {reviewPhotoPreview && (
                      <div className="mt-2 relative w-20 h-20 rounded-xl overflow-hidden border border-slate-300">
                        <img src={reviewPhotoPreview} alt="Review attachment preview" className="w-full h-full object-cover" />
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowReviewModal(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Close
                  </button>

                  <button
                    type="submit"
                    disabled={reviewSubmitting || eligibilityData?.already_reviewed}
                    className={`px-6 py-2.5 rounded-xl text-xs font-bold text-white shadow-md transition-all cursor-pointer ${
                      eligibilityData?.already_reviewed
                        ? 'bg-slate-400 cursor-not-allowed'
                        : 'bg-gradient-to-r from-tealaccent to-emerald-600 hover:from-tealaccent/90 hover:to-emerald-700'
                    }`}
                  >
                    {reviewSubmitting 
                      ? 'Saving Feedback...' 
                      : eligibilityData?.already_reviewed 
                      ? '✓ Feedback Already Submitted' 
                      : 'Submit Worker Ratings & Feedback'}
                  </button>
                </div>

              </form>
            )}

          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 4: DELETE COMPLAINT CONFIRMATION DIALOG            */}
      {/* ======================================================== */}
      {deleteConfirmTarget && (
        <div 
          id="delete-confirmation-dialog" 
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
        >
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-scale-up">
            <div className="p-6 bg-gradient-to-r from-red-500 to-rose-600 text-white flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center text-xl font-bold">
                  {modalMode === 'delete' ? '🗑️' : '⚠️'}
                </div>
                <div>
                  <h3 className="text-lg font-bold">
                    {modalMode === 'delete' ? 'Delete this complaint?' : 'Request / Confirm Cancellation'}
                  </h3>
                  <p className="text-xs text-red-100">
                    {modalMode === 'delete' ? 'Permanent Removal from Active Queues' : 'Submit Official Reason & Valid Proof'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => !deleting && !cancelling && setDeleteConfirmTarget(null)}
                disabled={deleting || cancelling}
                className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Modal Tabs: Delete vs Cancel with Valid Proof */}
            <div className="flex border-b border-slate-200 bg-slate-50 px-6 pt-3">
              <button
                type="button"
                onClick={() => setModalMode('delete')}
                className={`pb-2.5 px-4 text-xs font-bold transition-all border-b-2 flex items-center gap-1.5 ${
                  modalMode === 'delete'
                    ? 'border-red-600 text-red-700 bg-white rounded-t-xl'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <span>🗑️ Delete Complaint</span>
              </button>
              <button
                type="button"
                onClick={() => setModalMode('cancel')}
                className={`pb-2.5 px-4 text-xs font-bold transition-all border-b-2 flex items-center gap-1.5 ${
                  modalMode === 'cancel'
                    ? 'border-amber-600 text-amber-700 bg-white rounded-t-xl'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <span>⚠️ Cancel with Valid Proof</span>
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Complaint Overview Card */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-500">Complaint ID:</span>
                  <span className="font-bold text-deepnavy">{deleteConfirmTarget.complaint_code}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-500">Title:</span>
                  <span className="font-medium text-slate-700 truncate max-w-[200px]">{deleteConfirmTarget.title}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-500">Category:</span>
                  <span className="font-medium text-slate-700">{deleteConfirmTarget.category}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-500">Current Status:</span>
                  <span className="font-medium text-slate-700">{deleteConfirmTarget.status}</span>
                </div>
              </div>

              {/* MODE 1: PERMANENT DELETION */}
              {modalMode === 'delete' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-red-50 border border-red-200">
                    <p className="text-sm font-bold text-red-900">
                      Permanently remove this complaint?
                    </p>
                    <p className="text-xs text-red-700 mt-1 leading-relaxed">
                      This will permanently remove <strong>{deleteConfirmTarget.complaint_code}</strong> from the database and municipal queues. Any assigned technician will be notified and their active dispatch will be cleared. This action cannot be undone.
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      id="cancel-delete-btn"
                      onClick={() => setDeleteConfirmTarget(null)}
                      disabled={deleting || cancelling}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      id="confirm-delete-btn"
                      onClick={handleConfirmDelete}
                      disabled={deleting}
                      className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-md hover:shadow-lg transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {deleting ? (
                        <>
                          <svg className="animate-spin h-3.5 w-3.5 text-white" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                          </svg>
                          <span>Deleting...</span>
                        </>
                      ) : (
                        <span>Delete Complaint Permanently</span>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* MODE 2: CANCELLATION REQUEST WITH VALID PROOF */}
              {modalMode === 'cancel' && (
                <form onSubmit={handleRequestCancellation} className="space-y-4">
                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    <p className="font-bold">Official Cancellation Notice:</p>
                    <p className="mt-0.5 leading-relaxed text-[11px] text-amber-800">
                      Submit an official cancellation record with your verified reason and optional photo proof (e.g., issue resolved by community or submitted by mistake).
                    </p>
                  </div>

                  {/* Reason Category */}
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-deepnavy mb-1">
                      Cancellation Reason *
                    </label>
                    <select
                      value={cancelReasonCategory}
                      onChange={(e) => setCancelReasonCategory(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-amber-500"
                      required
                    >
                      <option value="Issue already resolved / fixed">Issue already resolved / fixed</option>
                      <option value="Submitted by mistake / duplicate complaint">Submitted by mistake / duplicate complaint</option>
                      <option value="Wrong location or incorrect details">Wrong location or incorrect details</option>
                      <option value="Work completed by local residents / self">Work completed by local residents / self</option>
                      <option value="Spurious or invalid issue">Spurious or invalid issue</option>
                      <option value="Other reason">Other reason</option>
                    </select>
                  </div>

                  {/* Detailed Explanation / Notes */}
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-deepnavy mb-1">
                      Detailed Notes / Explanation
                    </label>
                    <textarea
                      rows="2"
                      value={cancelNotes}
                      onChange={(e) => setCancelNotes(e.target.value)}
                      placeholder="Explain why you wish to cancel this ticket..."
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:ring-2 focus:ring-amber-500"
                    ></textarea>
                  </div>

                  {/* Valid Proof Upload */}
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-deepnavy mb-1">
                      Attach Valid Proof (Photo / Document)
                    </label>
                    <div className="flex items-center gap-3">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            setCancelProofFile(file);
                            setCancelProofPreview(URL.createObjectURL(file));
                          } else {
                            setCancelProofFile(null);
                            setCancelProofPreview(null);
                          }
                        }}
                        className="text-xs text-slate-500 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-amber-100 file:text-amber-800 hover:file:bg-amber-200 cursor-pointer"
                      />
                      {cancelProofPreview && (
                        <div className="w-12 h-12 rounded-xl overflow-hidden border border-slate-300 shadow-2xs shrink-0">
                          <img src={cancelProofPreview} alt="Proof preview" className="w-full h-full object-cover" />
                        </div>
                      )}
                    </div>
                    <span className="block text-[10px] text-mutedtext mt-1">
                      Upload photo showing current site condition or proof that issue is no longer present.
                    </span>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      id="cancel-modal-btn"
                      onClick={() => setDeleteConfirmTarget(null)}
                      disabled={cancelling || deleting}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      id="request-cancel-btn"
                      disabled={cancelling || deleting}
                      className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-md hover:shadow-lg transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {cancelling ? (
                        <>
                          <svg className="animate-spin h-3.5 w-3.5 text-white" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                          </svg>
                          <span>Submitting Cancellation...</span>
                        </>
                      ) : (
                        <span>Submit Cancellation with Proof</span>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
