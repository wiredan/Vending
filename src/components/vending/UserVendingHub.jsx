import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { FiSmartphone, FiZap, FiLayers, FiArrowLeft, FiAward, FiShield, FiGlobe, FiCheckCircle, FiGift } from 'react-icons/fi';
import VendingWalletCard from './VendingWalletCard';
import VendingFormTab from './VendingFormTab';
import VendingModalKYC from './VendingModalKYC';
import { vendingCache } from '../../utils/vendingCache';
import { THEME_CHANGE_EVENT, normalizeTheme, readSavedTheme } from '../Navbar';

const NETWORKS = [
    {
        id: 'mtn',
        name: 'MTN',
        color: 'bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 shadow-amber-500/25',
        border: 'border-amber-300',
        types: [
            { id: 'gifting', label: 'Gifting', available: true, activeClass: 'bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 border-amber-300 shadow-2xs' },
            { id: 'share', label: 'Data Share', available: true, activeClass: 'bg-gradient-to-r from-orange-500 to-amber-500 text-slate-950 border-orange-300 shadow-2xs' },
            { id: 'sme', label: 'SME', available: true, activeClass: 'bg-gradient-to-r from-yellow-500 to-amber-600 text-slate-950 border-yellow-300 shadow-2xs' }
        ]
    },
    {
        id: 'glo',
        name: 'GLO',
        color: 'bg-gradient-to-r from-emerald-500 via-green-600 to-emerald-700 text-white shadow-emerald-600/25',
        border: 'border-emerald-400',
        types: [
            { id: 'cg', label: 'Corporate CG', available: true, activeClass: 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white border-emerald-300 shadow-2xs' },
            { id: 'data', label: 'Standard Data', available: true, activeClass: 'bg-gradient-to-r from-green-600 to-emerald-700 text-white border-green-400 shadow-2xs' }
        ]
    }