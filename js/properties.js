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
  "text": "Panel lighting at night, %",
  "type": "slider",
  "min": 20,
  "max": 150,
  "value": 100
 },
 "parallax": {
  "order": 31,
  "text": "The view leans after the pointer",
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
  "text": "Room for the task bar, pixels",
  "type": "slider",
  "min": 0,
  "max": 200,
  "value": 0
 },
 "timescale": {
  "order": 2,
  "text": "The way at cruise",
  "type": "combo",
  "value": "1",
  "options": [
   {
    "label": "Full length",
    "value": "1"
   },
   {
    "label": "5 times shorter",
    "value": "5"
   },
   {
    "label": "20 times shorter",
    "value": "20"
   },
   {
    "label": "60 times shorter",
    "value": "60"
   }
  ],
  "condition": "here.value == true"
 },
 "autonext": {
  "order": 3,
  "text": "Choose the next airport by itself",
  "type": "bool",
  "value": true,
  "condition": "here.value == true"
 },
 "nextspan": {
  "order": 5,
  "text": "Length of such flights",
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
  "text": "Flies while closed, up to",
  "type": "combo",
  "value": "8",
  "options": [
   {
    "label": "Not at all",
    "value": "0"
   },
   {
    "label": "2 hours",
    "value": "2"
   },
   {
    "label": "8 hours",
    "value": "8"
   },
   {
    "label": "1 day",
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
  "text": "Heights in",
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
  "text": "Rare events on a flight",
  "type": "combo",
  "value": "usual",
  "options": [
   {
    "label": "Never",
    "value": "never"
   },
   {
    "label": "Rarely",
    "value": "rare"
   },
   {
    "label": "Now and then",
    "value": "usual"
   },
   {
    "label": "Often",
    "value": "often"
   }
  ],
  "condition": "here.value == true"
 },
 "handback": {
  "order": 11,
  "text": "My autopilot numbers steer for",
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
    "label": "As long as set",
    "value": "0"
   }
  ],
  "condition": "here.value == true"
 },
 "turnround": {
  "order": 4,
  "text": "Pause before it is chosen",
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
    "label": "As the climate is",
    "value": "climate"
   },
   {
    "label": "Always calm",
    "value": "calm"
   },
   {
    "label": "Many storms",
    "value": "stormy"
   }
  ],
  "condition": "here.value == true"
 },
 "daytime": {
  "order": 9,
  "text": "Light",
  "type": "combo",
  "value": "sun",
  "options": [
   {
    "label": "By the real sun",
    "value": "sun"
   },
   {
    "label": "Always day",
    "value": "day"
   },
   {
    "label": "Always evening",
    "value": "evening"
   },
   {
    "label": "Always night",
    "value": "night"
   }
  ],
  "condition": "here.value == true"
 },
 "savecode": {
  "order": 90,
  "text": "Load a save code (terminal: SETUP, COPY)",
  "type": "textinput",
  "value": ""
 },
 "traffic": {
  "order": 12,
  "text": "Other aircraft",
  "type": "combo",
  "value": "all",
  "options": [
   {
    "label": "None",
    "value": "none"
   },
   {
    "label": "On the map",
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
    "label": "On the screen",
    "value": "screen"
   },
   {
    "label": "In the log only",
    "value": "log"
   },
   {
    "label": "None",
    "value": "none"
   }
  ],
  "condition": "here.value == true"
 },
 "music": {
  "order": 14,
  "text": "Your music on the ADF (map's corner)",
  "type": "bool",
  "value": true,
  "condition": "here.value == true"
 },
 "bass": {
  "order": 15,
  "text": "The needles tremble with its bass",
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
  "text": "Things break",
  "type": "bool",
  "value": true,
  "condition": "here.value == true"
 }
};
