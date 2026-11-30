// Original ShipSimple geometric line icons. Zero external fonts, sprites, IDs, or network.
const NS='http://www.w3.org/2000/svg';
const shapes={
 packing:'<path class="ss-icon-wash" d="m4 10 8 3.5L20 10v8.5L12 22l-8-3.5Z"/><path d="M4 10v8.5L12 22l8-3.5V10m-16 0 8 3.5L20 10m-8 3.5V22M4 10 2.5 6.5 9.5 4 12 7.5 14.5 4l7 2.5L20 10"/>',
 tube:'<path class="ss-icon-wash" d="M7.5 4.5h9v15h-9Z"/><ellipse cx="12" cy="4.5" rx="4.5" ry="2"/><path d="M7.5 4.5v15c0 1.2 2 2 4.5 2s4.5-.8 4.5-2v-15M7.5 16c0 1.2 2 2 4.5 2s4.5-.8 4.5-2M10.5 9.5v4"/>',
 up:'<path d="M12 19V5m-6 6 6-6 6 6"/>',
 down:'<path d="M12 5v14m-6-6 6 6 6-6"/>',
 parcel:'<path class="ss-icon-wash" d="m3.5 7.5 8.5-4 8.5 4v9L12 20.5l-8.5-4Z"/><path d="m3.5 7.5 8.5 4 8.5-4M12 11.5v9M3.5 7.5v9L12 20.5l8.5-4v-9L12 3.5l-8.5 4Zm4.25-2 8.5 4v3.2"/>',
 parcels:'<path class="ss-icon-wash" d="m2.5 12.5 5-2.2 5 2.2v6.3l-5 2.2-5-2.2Zm9.5-7 5-2.2 4.5 2.2v6.5L17 14.2l-5-2.2Z"/><path d="m2.5 12.5 5 2.2 5-2.2M7.5 14.7V21m-5-8.5v6.3l5 2.2 5-2.2v-6.3l-5-2.2-5 2.2Zm9.5-7 5 2.2 4.5-2.2M17 7.7v6.5M12 5.5v4.5m9.5-4.5v6.5L17 14.2l-3-1.3M12 5.5l5-2.2 4.5 2.2"/>',
 sender:'<circle class="ss-icon-wash" cx="9" cy="8" r="3.75"/><circle cx="9" cy="8" r="3.75"/><path d="M2.5 20a6.5 6.5 0 0 1 11-4.6M15.5 15.5H21m-2.5-2.5 2.5 2.5-2.5 2.5"/>',
 recipient:'<circle class="ss-icon-wash" cx="15" cy="8" r="3.75"/><circle cx="15" cy="8" r="3.75"/><path d="M21.5 20a6.5 6.5 0 0 0-11-4.6M3 15.5h5.5M6 13l2.5 2.5L6 18"/>',
 address:'<path class="ss-icon-wash" d="M12 21.5s7.5-7.2 7.5-12a7.5 7.5 0 1 0-15 0c0 4.8 7.5 12 7.5 12Z"/><path d="M12 21.5s7.5-7.2 7.5-12a7.5 7.5 0 1 0-15 0c0 4.8 7.5 12 7.5 12Z"/><circle cx="12" cy="9.5" r="2.6"/>',
 store:'<path class="ss-icon-wash" d="M4.5 10.5h15v10h-15Z"/><path d="M4.5 11.5v9h15v-9M3 9.5l1.5-5.5h15L21 9.5a2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0ZM9.5 20.5v-5.5h5v5.5"/>',
 scale:'<rect class="ss-icon-wash" x="3.5" y="5.5" width="17" height="15" rx="3"/><rect x="3.5" y="5.5" width="17" height="15" rx="3"/><path d="M8 5.5V3.5h8v2M7.5 13.5a4.5 4.5 0 0 1 9 0Zm4.5-1.5 1.8-2.4M8.5 17.5h7"/>',
 ruler:'<path class="ss-icon-wash" d="M3.5 15.5 15.5 3.5l5 5-12 12Z"/><path d="M3.5 15.5 15.5 3.5l5 5-12 12ZM7.5 11.5l2 2m1.5-5.5 2 2m1.5-5.5 2 2M5 17l1.8 1.8"/>',
 envelope:'<rect class="ss-icon-wash" x="2.5" y="5" width="19" height="14" rx="2.5"/><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>',
 pouch:'<path class="ss-icon-wash" d="M6.5 5.5h11l1.8 14a1.5 1.5 0 0 1-1.5 1.5H6.2a1.5 1.5 0 0 1-1.5-1.5Z"/><path d="M6.5 5.5h11l1.8 14a1.5 1.5 0 0 1-1.5 1.5H6.2a1.5 1.5 0 0 1-1.5-1.5ZM8.5 5.5V3.5h7v2M7.5 9h9M9.5 13h5"/>',
 irregular:'<path class="ss-icon-wash" d="m3.5 8.5 4.5-5h8l4.5 5v8.5l-5.5 3.5H7.5l-4-5.5Z"/><path d="m3.5 8.5 4.5-5h8l4.5 5v8.5l-5.5 3.5H7.5l-4-5.5Zm0 0 7.5 2.8 9.5-2.8M11 11.3v9.2"/>',
 tape:'<ellipse class="ss-icon-wash" cx="10.5" cy="9" rx="7" ry="4.5"/><ellipse cx="10.5" cy="9" rx="7" ry="4.5"/><ellipse cx="10.5" cy="9" rx="2.6" ry="1.5"/><path d="M3.5 9v5.5c0 2.5 3.1 4.5 7 4.5h3.5m3.5-10v4.5m-1 1.5H21v5.5h-6.5l2-2.5Z"/>',
 cushioning:'<rect class="ss-icon-wash" x="3.5" y="3.5" width="17" height="17" rx="3"/><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><circle cx="8.5" cy="8.5" r="1.8"/><circle cx="15.5" cy="8.5" r="1.8"/><circle cx="8.5" cy="15.5" r="1.8"/><circle cx="15.5" cy="15.5" r="1.8"/>',
 tools:'<path class="ss-icon-wash" d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3-3a5.5 5.5 0 0 1-7.4 7.4l-6.3 6.3a2.1 2.1 0 0 1-3-3l6.3-6.3a5.5 5.5 0 0 1 7.4-7.4Z"/><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3-3a5.5 5.5 0 0 1-7.4 7.4l-6.3 6.3a2.1 2.1 0 0 1-3-3l6.3-6.3a5.5 5.5 0 0 1 7.4-7.4Z"/>',
 compare:'<rect class="ss-icon-wash" x="3.5" y="4.5" width="6.5" height="15.5" rx="1.5"/><rect class="ss-icon-wash" x="14" y="8" width="6.5" height="12" rx="1.5"/><rect x="3.5" y="4.5" width="6.5" height="15.5" rx="1.5"/><rect x="14" y="8" width="6.5" height="12" rx="1.5"/><path d="M6 8.5h1.5M6 12h1.5m9 0H18m-12 3.5h1.5m9 0H18M13.5 4h6.5m-2.5-2L20 4l-2.5 2"/>',
 truck:'<path class="ss-icon-wash" d="M2.5 6h11.5v11.5H2.5Zm11.5 4h4l3.5 3.5v4H14Z"/><path d="M2.5 17.5V6h11.5v11.5m0-7.5h4l3.5 3.5v4h-2.5M8 17.5h6.5M14 13.5h7.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="17.5" cy="18" r="2.5"/>',
 register:'<rect class="ss-icon-wash" x="5.5" y="3.5" width="13" height="6.5" rx="1.5"/><rect class="ss-icon-wash" x="3" y="13.5" width="18" height="7" rx="1.5"/><rect x="5.5" y="3.5" width="13" height="6.5" rx="1.5"/><path d="M3 14.5 5.5 10h13l2.5 4.5v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1ZM3 16.5h18M10 19h4M8.5 6.8h7"/>',
 receipt:'<path class="ss-icon-wash" d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21Z"/><path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21ZM8.5 8h7m-7 4h7m-7 4h4"/>',
 cash:'<rect class="ss-icon-wash" x="2.5" y="6" width="19" height="12" rx="2.5"/><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M5.5 3.5h13M2.5 10a3.5 3.5 0 0 0 3.5-3.5M18 6.5a3.5 3.5 0 0 0 3.5 3.5M2.5 14a3.5 3.5 0 0 1 3.5 3.5M18 17.5a3.5 3.5 0 0 1 3.5-3.5"/><circle cx="12" cy="12" r="2.6"/>',
 card:'<rect class="ss-icon-wash" x="2.5" y="5" width="19" height="14" rx="2.5"/><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 9.5h19M6.5 14.5h3.5m4 0h3.5"/>',
 printer:'<rect class="ss-icon-wash" x="2.5" y="8.5" width="19" height="8.5" rx="2"/><path d="M6.5 8.5V3.5h11v5M6.5 17h-2a2 2 0 0 1-2-2v-4.5a2 2 0 0 1 2-2h15a2 2 0 0 1 2 2V15a2 2 0 0 1-2 2h-2M6.5 13.5h11v7h-11ZM9.5 17h5"/>',
 label:'<path class="ss-icon-wash" d="M3.5 4.5a1 1 0 0 1 1-1h6.8l9 9a1.4 1.4 0 0 1 0 2l-5.8 5.8a1.4 1.4 0 0 1-2 0l-9-9Z"/><path d="M3.5 4.5a1 1 0 0 1 1-1h6.8l9 9a1.4 1.4 0 0 1 0 2l-5.8 5.8a1.4 1.4 0 0 1-2 0l-9-9Z"/><circle cx="7.8" cy="7.8" r="1.2"/>',
 barcode:'<rect class="ss-icon-wash" x="3" y="4.5" width="18" height="15" rx="2"/><path d="M3 8V5.5a1 1 0 0 1 1-1h2.5m11 0H20a1 1 0 0 1 1 1V8m0 8v2.5a1 1 0 0 1-1 1h-2.5m-11 0H4a1 1 0 0 1-1-1V16M7 8.5v7m3-7v7m2.5-7v7m2.5-7v7m2.5-7v7"/>',
 history:'<circle class="ss-icon-wash" cx="12.5" cy="12" r="8.5"/><path d="M4 11a8.5 8.5 0 1 1 1.8 6.3M4 5.5V11h5.5M12.5 7.5V12l3.2 2"/>',
 customers:'<circle class="ss-icon-wash" cx="9" cy="8" r="3.5"/><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.2 3.2 0 0 1 0 6.4m2.2 3a5.5 5.5 0 0 1 3.3 5.8"/>',
 mailbox:'<path class="ss-icon-wash" d="M3.5 11.5a6.5 6.5 0 0 1 13 0v5.5h-13Z"/><path d="M3.5 11.5a6.5 6.5 0 0 1 13 0v5.5h-13Zm13 5.5H21v-5.5A6.5 6.5 0 0 0 14.5 5H10m-1 12v4m4-4v4M6.5 12h6.5m.5-4.5h6V3.5h-4.5v4"/>',
 document:'<path class="ss-icon-wash" d="M5.5 3h8.5l4.5 4.5V21h-13Z"/><path d="M5.5 3h8.5l4.5 4.5V21h-13ZM14 3v5h4.5M8.5 12h7m-7 4h7m-7 3h4"/>',
 chart:'<rect class="ss-icon-wash" x="4.5" y="14" width="3.5" height="6.5" rx=".8"/><rect class="ss-icon-wash" x="10.25" y="10" width="3.5" height="10.5" rx=".8"/><rect class="ss-icon-wash" x="16" y="5" width="3.5" height="15.5" rx=".8"/><path d="M3 20.5h18M6.25 14v6.5M12 10v10.5M17.75 5v15.5"/>',
 clock:'<circle class="ss-icon-wash" cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
 lock:'<rect class="ss-icon-wash" x="4.5" y="10.5" width="15" height="10.5" rx="2.5"/><rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5"/><path d="M7.5 10.5V7.5a4.5 4.5 0 0 1 9 0v3M12 14.5v2.5"/>',
 shield:'<path class="ss-icon-wash" d="m12 2.5 8 3.5v5.8c0 4.8-3.5 8.5-8 10-4.5-1.5-8-5.2-8-10V6Z"/><path d="m12 2.5 8 3.5v5.8c0 4.8-3.5 8.5-8 10-4.5-1.5-8-5.2-8-10V6Zm-3.5 9.5 2.5 2.5 5-5"/>',
 settings:'<circle class="ss-icon-wash" cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 .92-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51.92H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
 help:'<circle class="ss-icon-wash" cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.7 2.7 0 1 1 3.8 2.5c-.9.4-1.3 1-1.3 2.1m0 3.2h.01"/>',
 add:'<circle class="ss-icon-wash" cx="12" cy="12" r="9"/><path d="M12 6.5v11M6.5 12h11"/>',
 remove:'<circle class="ss-icon-wash" cx="12" cy="12" r="9"/><path d="M6.5 12h11"/>',
 trash:'<path class="ss-icon-wash" d="m5.5 7 1 13.5h11l1-13.5Z"/><path d="M3.5 6.5h17M8.5 6.5V3.5h7v3M5.5 6.5l1 14h11l1-14M10 10.5v6m4-6v6"/>',
 edit:'<path class="ss-icon-wash" d="m4.5 15.5 10.5-10.5 4 4L8.5 19.5l-4.5 1Z"/><path d="m4.5 15.5 10.5-10.5a2 2 0 0 1 2.8 0l1.2 1.2a2 2 0 0 1 0 2.8L8.5 19.5l-4.5 1Zm8.5-8.5 4 4"/>',
 save:'<path class="ss-icon-wash" d="M4 3.5h13l3.5 3.5v13.5H4Z"/><path d="M4 3.5h13l3.5 3.5v13.5H4ZM7.5 3.5v5.5h8.5V3.5M7.5 20.5v-7h9v7"/>',
 copy:'<rect class="ss-icon-wash" x="8" y="8" width="12.5" height="13" rx="2"/><rect x="8" y="8" width="12.5" height="13" rx="2"/><path d="M16 8V4.5a1.5 1.5 0 0 0-1.5-1.5H5a1.5 1.5 0 0 0-1.5 1.5V15A1.5 1.5 0 0 0 5 16.5h3"/>',
 upload:'<path class="ss-icon-wash" d="M3.5 15.5h17v5h-17Z"/><path d="M3.5 15.5v4a1 1 0 0 0 1 1h15a1 1 0 0 0 1-1v-4M12 15.5V4m-4.5 4.5L12 4l4.5 4.5"/>',
 download:'<path class="ss-icon-wash" d="M3.5 15.5h17v5h-17Z"/><path d="M3.5 15.5v4a1 1 0 0 0 1 1h15a1 1 0 0 0 1-1v-4M12 4v11.5m-4.5-4.5L12 15.5 16.5 11"/>',
 search:'<circle class="ss-icon-wash" cx="10.5" cy="10.5" r="6.5"/><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
 check:'<circle class="ss-icon-wash" cx="12" cy="12" r="9"/><path d="m6.5 12.5 3.5 3.5 7.5-8"/>',
 close:'<path d="m6.5 6.5 11 11m0-11-11 11"/>',
 back:'<path d="M19 12H5m6-6-6 6 6 6"/>',
 next:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
 refresh:'<circle class="ss-icon-wash" cx="12" cy="12" r="8.5"/><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4.5V10h5.5"/>',
 email:'<rect class="ss-icon-wash" x="2.5" y="5" width="19" height="14" rx="2.5"/><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>',
 international:'<circle class="ss-icon-wash" cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="3.8" ry="9"/><path d="M3 12h18M4.8 7.5h14.4M4.8 16.5h14.4"/>',
 stock:'<path class="ss-icon-wash" d="m3.5 12.5 4.5-2 4.5 2v6.5L8 21l-4.5-2Zm8.5-7 4.5-2 4.5 2v6.5L16.5 14 12 12Z"/><path d="m3.5 12.5 4.5 2 4.5-2M8 14.5V21m-4.5-8.5V19L8 21l4.5-2v-6.5L8 10.5l-4.5 2Zm8.5-7 4.5 2 4.5-2m-4.5 2V14M12 5.5V10m9-4.5V12l-4.5 2-2.5-1.1M12 5.5l4.5-2 4.5 2"/>',
 supplier:'<path class="ss-icon-wash" d="M3.5 8.5 12 3.5l8.5 5V20.5h-17Z"/><path d="M3.5 8.5 12 3.5l8.5 5V20.5h-17ZM8.5 20.5v-6.5h7v6.5M8 10.5h.01M12 8.5h.01M16 10.5h.01"/>',
 calendar:'<rect class="ss-icon-wash" x="3.5" y="4.5" width="17" height="16.5" rx="2.5"/><rect x="3.5" y="4.5" width="17" height="16.5" rx="2.5"/><path d="M8 2.5v4m8-4v4M3.5 9.5h17M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 17h.01M12 17h.01"/>',
 eye:'<path class="ss-icon-wash" d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7Z"/><path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="2.8"/>',
 backup:'<rect class="ss-icon-wash" x="3.5" y="13.5" width="17" height="7" rx="2"/><rect x="3.5" y="13.5" width="17" height="7" rx="2"/><path d="M7.5 17h4.5m4.5 0h.01M8.5 8.5 12 5l3.5 3.5M12 13.5V5"/>',
 practice:'<path class="ss-icon-wash" d="m3 9 9-4.5L21 9l-9 4.5Z"/><path d="m3 9 9-4.5L21 9l-9 4.5Zm4 2.2v5.8c2.8 2.5 7.2 2.5 10 0v-5.8M21 9v6.5"/>',
 return:'<path class="ss-icon-wash" d="m9.5 8.5 5.5-2.8 5.5 2.8v8.5L15 19.8 9.5 17Z"/><path d="m9.5 8.5 5.5-2.8 5.5 2.8v8.5L15 19.8 9.5 17m0-8.5L15 11.3l5.5-2.8M15 11.3v8.5M3 8.5h6.5M5.8 5.8 3 8.5l2.8 2.7"/>',
 cart:'<path class="ss-icon-wash" d="M6 7.5h15l-1.8 8.5H7.8Z"/><path d="M2.5 4h2.8l2.5 12h11.4l1.8-8.5H6M8.5 16l-.8 2.5h11.5"/><circle cx="9.2" cy="21" r="1.2"/><circle cx="17.8" cy="21" r="1.2"/>',
 stamp:'<rect class="ss-icon-wash" x="4.5" y="4.5" width="15" height="15" rx="2"/><rect x="4.5" y="4.5" width="15" height="15" rx="2"/><rect x="7.5" y="7.5" width="9" height="9" rx="1"/><path d="M3 8h1.5M3 12h1.5M3 16h1.5M19.5 8H21m-1.5 4H21m-1.5 4H21M8 3v1.5M12 3v1.5M16 3v1.5M8 19.5V21m4-1.5V21m4-1.5V21"/>'
};
export const COUNTER_ICON_NAMES=Object.freeze(Object.keys(shapes));
export function icon(name,size=24){
  if(!Object.hasOwn(shapes,name))throw new TypeError('Choose a known counter icon.');
  if(!Number.isFinite(size)||size<12||size>64)throw new TypeError('Counter icons use sizes from12to64.');
  const svg=document.createElementNS(NS,'svg');svg.classList.add('ss-icon');svg.dataset.icon=name;svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width',String(size));svg.setAttribute('height',String(size));svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.innerHTML=shapes[name];return svg;
}
const IDS={
 'fast-paste-sender':'copy','fast-paste-recipient':'copy','fa-title':'address','fa-read':'eye','fa-use':'check','fast-cash-buy':'printer','history-title':'history','psl-title':'barcode','psl-close':'close','psl-preview':'eye','psl-print':'printer','manager-shipping-overview':'chart','so-title':'chart','so-view':'eye','so-download':'download','so-close':'close','history-find':'search','history-clear':'refresh','history-next':'next','history-previous':'back','station-new-shipment':'parcel','station-register':'register','station-customers':'customers','station-history':'history','station-mail-services':'mailbox','station-utilities':'label','station-staff':'customers','settings-button':'settings','help-button':'help',
 'station-step-1':'address','station-step-2':'parcels','station-step-3':'compare','station-step-4':'printer','customer-sender-title':'sender','counter-recipient-title':'recipient',
 'price-title':'cash','package-title':'parcels','carriers-title':'compare','pb-title':'cash','pb-add':'add','pb-close':'close','settings-title':'settings','help-title':'help','connections-title':'compare','reset-title':'refresh','register-title':'register','ca-title':'customers','cu-title':'label','ms-title':'mailbox','me-title':'mailbox','ci-title':'upload','ip-title':'stock','ld-title':'label','mf-title':'document','mi-title':'calendar','nt-title':'email','ae-title':'chart','staff-title':'customers','readiness-title':'shield','il-title':'printer','pricing-title':'compare','reports-title':'chart','backup-title':'backup','packing-manager-title':'tape','operations-title':'parcels','carrier-closeout-title':'truck','browser-helper-title':'tools',
 'packing-section-title':'packing','add-package-box':'parcels','copy-package':'copy','copy-sender-details':'copy','copy-total':'register','copy-summary':'copy','new-package':'refresh','confirm-reset':'parcel','station-back':'back','station-next':'next','station-carrier-link':'truck','station-open-setup':'settings','station-use-websites':'international','review-label':'check','buy-label':'printer','manual-complete-button':'check','auto-manual-complete-button':'check','station-manual-register':'register','website-begin-button':'truck','station-register-shipment':'register',
 'manager-readiness':'shield','manager-staff':'customers','manager-mail-services':'mailbox','manager-customers':'customers','manager-counter-utilities':'label','manager-customer-import':'upload','manager-stock-orders':'stock','manager-label-designer':'label','manager-carrier-paperwork':'truck','manager-notifications':'email','manager-mailbox-forms':'document','manager-mailbox-id-report':'calendar','manager-bookkeeper-export':'chart','packing-setup-link':'edit','packing-add-item':'tape','packing-save-catalog':'save','packing-cancel':'back',
 'cu-labels-tab':'label','cu-catalog-tab':'barcode','cu-import-label':'printer','cu-stock-orders':'stock','cu-postage-balance':'cash','postage-balance-title':'envelope','cu-label-designer':'edit','ca-notifications':'email','history-carrier-paperwork':'truck','cu-preview-label':'eye','cu-print-zebra':'printer','cu-print-browser':'printer','cu-download-zpl':'download','cu-preview-csv':'eye','cu-save-csv':'save','mi-export':'download',
 'open-practice':'practice','practice-fill-example':'parcels','practice-close':'back','practice-label-preview':'eye','practice-inline-label-preview':'eye','report-csv':'download','report-save':'save','report-today':'calendar','local-reports-button':'chart','browser-helper-button':'tools','register-pay-cash':'cash','print-quote':'printer'
};
const ACTIONS=new Map(Object.entries({
 'close':'close','cancel':'back','back':'back','save':'save','save changes':'save','save settings':'save','save draft':'save','add':'add','remove':'remove','add item':'add','+ add item':'add','remove item':'trash','remove box':'remove','remove this stamp type':'remove','use box 1 size':'copy','undo':'return','edit':'edit','edit details':'edit','search':'search','find':'search','refresh':'refresh','try prices again':'refresh','download csv':'download','export csv':'download','save this view as csv':'download','print receipt':'printer','print customer receipt':'printer','print drop-off receipt':'printer','show dates':'calendar','show report':'chart','open rental':'mailbox','renew rental':'calendar','rent this mailbox':'mailbox','receive package':'parcels','receive prepaid package':'parcels','add customer':'customers','new customer':'customers','new invoice':'receipt','open this mailbox record':'mailbox','suppliers':'supplier','orders & low stock':'stock','forwarding':'truck','renewal follow-up':'calendar','incoming packages':'parcels','mailboxes':'mailbox','send this email':'email','queue this email':'email','preview email':'eye','check secure connection':'shield','create a label layout':'edit','preview label':'eye','print one copy':'printer','make shelf label':'barcode','preview & print':'printer','duplicate':'copy','save as new template':'copy','add heading':'add','add note':'add','add barcode':'barcode','add separator':'add','add logo':'upload','move up':'up','move down':'down','record carrier handoff':'truck','back to today':'back','back to mailboxes':'back','back to mailbox drafts':'back'
}));
const ENVELOPES=new Set(['FedExEnvelope','UPSLetter','FlatRateEnvelope','FlatRateLegalEnvelope','FlatRatePaddedEnvelope','FlatRateWindowEnvelope','FlatRateCardboardEnvelope','SmallFlatRateEnvelope','ExpressFlatRateEnvelope','ExpressFlatRateLegalEnvelope','ExpressFlatRatePaddedEnvelope','DHLExpressEnvelope']);
const POUCHES=new Set(['FedExPak','Pak','DHLFlyer']);
const TUBES=new Set(['FedExTube','Tube']);
const PACKAGING_ICONS={box:'parcel',envelope:'envelope',pouch:'pouch',irregular:'irregular',fedex:'parcel',ups:'parcel',usps:'parcel',dhl:'parcel','usps-parcel':'parcel','usps-letter':'envelope','usps-flat':'envelope','usps-letter-postage':'envelope','usps-flat-postage':'envelope'};
const SKIP='svg,option,label,input,textarea,select,script,style,template,[data-no-counter-icons],#cu-print-sheet,#ms-print-sheet,#ops-custody-receipt,.register-receipt,.customer-receipt,.receipt-content,.print-only,[data-print-only]';
const normalize=value=>String(value||'').replace(/\s+/g,' ').trim().toLowerCase();
let installed;
export function initCounterIcons({root=document}={}){
  if(installed)return installed;
  if(!document.getElementById('counter-icons-style')){const sheet=document.createElement('link');sheet.id='counter-icons-style';sheet.rel='stylesheet';sheet.href=new URL('./counter-icons.css',import.meta.url).href;document.head.append(sheet);}
  function decorate(target,name){
    if(!target||target.closest(SKIP)||!Object.hasOwn(shapes,name))return;
    const current=[...target.children].filter(child=>child.classList.contains('ss-icon'));
    if(current.length===1&&current[0].dataset.icon===name)return;
    for(const child of current)child.remove();
    target.prepend(icon(name,target.matches('h1,h2,h3,legend')?22:19));target.classList.add('ss-icon-label');
  }
  function refresh(){
    for(const [id,name]of Object.entries(IDS))decorate(root.querySelector('#'+id),name);
    const heading=root.querySelector('#station-step-title'),stepNames={addresses:'address',boxes:'parcels','shipping options':'compare','payment & labels':'printer'};if(heading)decorate(heading,stepNames[normalize(heading.textContent)]);
    for(const target of root.querySelectorAll('.people-store-origin > div > strong'))decorate(target,'store');
    for(const target of root.querySelectorAll('.station-payment > h2'))decorate(target,'printer');
    for(const target of root.querySelectorAll('.station-mini-summary > h3'))decorate(target,'parcel');
    for(const target of root.querySelectorAll('.pb-stamp-row > legend'))decorate(target,'envelope');
    for(const target of root.querySelectorAll('#rate-options .select-quote'))decorate(target,'check');
    for(const box of root.querySelectorAll('#package-boxes > .package-box')){const kind=box.querySelector('select[id$="-packaging-kind"]')?.value||'box',stock=box.querySelector('select[id$="-carrier-packaging"]')?.value,name=['fedex','ups','usps','dhl'].includes(kind)?ENVELOPES.has(stock)?'envelope':POUCHES.has(stock)?'pouch':TUBES.has(stock)?'tube':'parcel':PACKAGING_ICONS[kind]||'parcel';decorate(box.querySelector(':scope > .box-legend'),name);decorate(box.querySelector('.packaging-choice > summary'),name);decorate(box.querySelector('.packaging-mailing > legend'),'envelope');decorate(box.querySelector('.weight-group > legend'),'scale');decorate(box.querySelector('.size-group > legend'),'ruler');}
    for(const row of root.querySelectorAll('#packing-choices > .packing-choice')){decorate(row.querySelector('.packing-choice-name > strong'),'packing');for(const button of row.querySelectorAll('.packing-quantity > button')){const key=normalize(button.textContent);if(key==='add'||key==='remove')decorate(button,key);}}
    for(const target of root.querySelectorAll('dialog button,.station-step-actions button,.packing-quantity button,.box-tools button')){const name=ACTIONS.get(normalize(target.textContent));if(name)decorate(target,name);}
    for(const target of root.querySelectorAll('[data-counter-icon]'))decorate(target,target.dataset.counterIcon);
  }
  let queued=false,stopped=false;
  const observer=new MutationObserver(records=>{
    if(stopped||queued||records.every(record=>[...record.addedNodes,...record.removedNodes].every(node=>node.nodeType===1&&node.classList?.contains('ss-icon'))))return;
    queued=true;queueMicrotask(()=>{queued=false;if(!stopped)refresh();});
  });
  refresh();observer.observe(root===document?document.body:root,{childList:true,subtree:true});
  installed={refresh,disconnect(){stopped=true;observer.disconnect();installed=null;}};return installed;
}
