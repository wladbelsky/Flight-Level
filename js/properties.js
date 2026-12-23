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
  "order": 1,
  "text": "Flight speed (above 10 000 ft)",
  "type": "combo",
  "value": "1",
  "options": [
   {
    "label": "Real time",
    "value": "1"
   },
   {
    "label": "5× faster",
    "value": "5"
   },
   {
    "label": "20× faster",
    "value": "20"
   },
   {
    "label": "60× faster",
    "value": "60"
   }
  ]
 }
};
