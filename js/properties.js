'use strict';
/* Generated from project.json by tools/gen_properties.py — do not edit by hand */
const WE_PROPERTIES = {
 "schemecolor": {
  "order": 0,
  "text": "ui_browse_properties_scheme_color",
  "type": "color",
  "value": "0.11 0.11 0.1"
 },
 "light": {
  "order": 30,
  "text": "Night panel lighting, %",
  "type": "slider",
  "min": 20,
  "max": 150,
  "value": 100
 },
 "parallax": {
  "order": 31,
  "text": "View follows the pointer",
  "type": "bool",
  "value": true
 },
 "quality": {
  "order": 40,
  "text": "Graphics quality",
  "type": "combo",
  "value": "auto",
  "options": [
   {
    "label": "Auto",
    "value": "auto"
   },
   {
    "label": "Low (30 fps)",
    "value": "low"
   },
   {
    "label": "High",
    "value": "high"
   }
  ]
 },
 "bottom": {
  "order": 32,
  "text": "Taskbar margin, px",
  "type": "slider",
  "min": 0,
  "max": 200,
  "value": 0
 },
 "autonext": {
  "order": 3,
  "text": "Choose next airport automatically",
  "type": "bool",
  "value": true,
  "condition": "here.value == true"
 },
 "nextspan": {
  "order": 5,
  "text": "Flight length",
  "type": "combo",
  "value": "medium",
  "options": [
   {
    "label": "Short",
    "value": "short"
   },
   {
    "label": "Medium",
    "value": "medium"
   },
   {
    "label": "Long",
    "value": "long"
   },
   {
    "label": "Any",
    "value": "any"
   }
  ],
  "condition": "here.value == true"
 },
 "maxaway": {
  "order": 6,
  "text": "Fly on while closed",
  "type": "combo",
  "value": "8",
  "options": [
   {
    "label": "Off",
    "value": "0"
   },
   {
    "label": "Up to 2 hours",
    "value": "2"
   },
   {
    "label": "Up to 8 hours",
    "value": "8"
   },
   {
    "label": "Up to 1 day",
    "value": "24"
   }
  ],
  "condition": "here.value == true"
 },
 "callsign": {
  "order": 7,
  "text": "Callsign",
  "type": "textinput",
  "value": "TANGENT 417",
  "condition": "here.value == true"
 },
 "units": {
  "order": 16,
  "text": "Altitude units",
  "type": "combo",
  "value": "ft",
  "options": [
   {
    "label": "Feet",
    "value": "ft"
   },
   {
    "label": "Metres",
    "value": "m"
   }
  ],
  "condition": "here.value == true"
 },
 "events": {
  "order": 10,
  "text": "Events",
  "type": "combo",
  "value": "usual",
  "options": [
   {
    "label": "Off",
    "value": "never"
   },
   {
    "label": "Rare",
    "value": "rare"
   },
   {
    "label": "Normal",
    "value": "usual"
   },
   {
    "label": "Frequent",
    "value": "often"
   }
  ],
  "condition": "here.value == true"
 },
 "handback": {
  "order": 11,
  "text": "Autopilot override",
  "type": "combo",
  "value": "10",
  "options": [
   {
    "label": "5 minutes",
    "value": "5"
   },
   {
    "label": "10 minutes",
    "value": "10"
   },
   {
    "label": "30 minutes",
    "value": "30"
   },
   {
    "label": "Until cancelled",
    "value": "0"
   }
  ],
  "condition": "here.value == true"
 },
 "turnround": {
  "order": 4,
  "text": "Wait on stand",
  "type": "combo",
  "value": "10",
  "options": [
   {
    "label": "2 minutes",
    "value": "2"
   },
   {
    "label": "5 minutes",
    "value": "5"
   },
   {
    "label": "10 minutes",
    "value": "10"
   },
   {
    "label": "20 minutes",
    "value": "20"
   },
   {
    "label": "40 minutes",
    "value": "40"
   },
   {
    "label": "60 minutes",
    "value": "60"
   }
  ],
  "condition": "here.value == true"
 },
 "weather": {
  "order": 8,
  "text": "Weather",
  "type": "combo",
  "value": "climate",
  "options": [
   {
    "label": "Seasonal",
    "value": "climate"
   },
   {
    "label": "Calm",
    "value": "calm"
   },
   {
    "label": "Stormy",
    "value": "stormy"
   }
  ],
  "condition": "here.value == true"
 },
 "daytime": {
  "order": 9,
  "text": "Time of day",
  "type": "combo",
  "value": "sun",
  "options": [
   {
    "label": "Real",
    "value": "sun"
   },
   {
    "label": "Day",
    "value": "day"
   },
   {
    "label": "Evening",
    "value": "evening"
   },
   {
    "label": "Night",
    "value": "night"
   }
  ],
  "condition": "here.value == true"
 },
 "savecode": {
  "order": 90,
  "text": "Load save code",
  "type": "textinput",
  "value": ""
 },
 "traffic": {
  "order": 12,
  "text": "Traffic",
  "type": "combo",
  "value": "all",
  "options": [
   {
    "label": "Off",
    "value": "none"
   },
   {
    "label": "Map only",
    "value": "map"
   },
   {
    "label": "Map and radio",
    "value": "all"
   }
  ],
  "condition": "here.value == true"
 },
 "checks": {
  "order": 13,
  "text": "Checklists",
  "type": "combo",
  "value": "screen",
  "options": [
   {
    "label": "On screen",
    "value": "screen"
   },
   {
    "label": "Log only",
    "value": "log"
   },
   {
    "label": "Off",
    "value": "none"
   }
  ],
  "condition": "here.value == true"
 },
 "music": {
  "order": 14,
  "text": "Show music on the ADF",
  "type": "bool",
  "value": true,
  "condition": "here.value == true"
 },
 "bass": {
  "order": 15,
  "text": "Needles react to bass",
  "type": "bool",
  "value": false,
  "condition": "here.value == true"
 },
 "here": {
  "order": 1,
  "text": "Override panel settings",
  "type": "bool",
  "value": false
 },
 "faults": {
  "order": 17,
  "text": "Failures",
  "type": "bool",
  "value": true,
  "condition": "here.value == true"
 }
};
