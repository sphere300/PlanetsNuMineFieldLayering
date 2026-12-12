// ==UserScript==
// @name          Planets.nu - Minefield Layering Plugin
// @namespace     planetsnu/mineFieldLayering
// @version       1.2
// @date          2026-12-12
// @author        sphere300
// @description   A map plugin to make mine layering easier to do
// @include       http://planets.nu/*
// @include       http://play.planets.nu/*
// @include       http://test.planets.nu/*
// @include       https://mobile.planets.nu/*
// @include       https://planets.nu/*

// ==/UserScript==

/*
How it works:
When a ship lays mines, the host looks for your own minefield of the same type whose centre is closest to the
ship. If the ship is inside that closest field the mines are added to it, otherwise a new field is created.
So a point inside one of your fields (A) still gets a NEW field when the centre of another of your fields (B)
is closer than A's centre and the point is outside B. Ships sit on whole light year coordinates, so the overlay
fills every grid square where this holds: inside at least one of your fields, but outside the field whose
centre is nearest.

The squares are for laying mines NEXT turn. Host order is mine laying, sweeping, decay, ..., movement, so a ship
moved into position this turn lays against fields that have taken this turn's mine laying (as predicted by the
client from your ships' orders) and lost 5% of their mines to decay. Sweeping and mines destroying mines are not
predicted.

Mine laying prediction:
The "Predict Mine Laying" button opens a dialog where you pick the laying race (player), normal or Crystal web mines,
the torpedo type and count, and where the mines are laid: a grid square or a ship, both picked by clicking on the map.
"Lay Minefield" adds the prediction to the map as a red hatched circle showing the field after this turn's host run,
following the host order: mine laying (Robots lay 4x, field size caps from Lay Large / Dense Minefields, joining the
closest field of the same owner and type), mine sweeping (beams sweep 4x normal / 3x web mines, normal fields can be
swept from 5 ly outside, Colonial fighters sweep 20 units each within 100 ly unless the owner has fighter sweep
immunity, ion storms block beam sweeping, allies with safe passage do not sweep), decay (5%, 15% touching a nebula) and
mines destroy mines (touching normal fields of players without safe passage both lose the smaller field's mines; web and
hidden fields take no part, players shown on the same team never collide, and other relations between two other players
are unknown so they are assumed hostile). The Collisions drop down lists every player, checked unless visibly allied
with the selected race or the selected ship's owner (same team or safe passage both ways); an unchecked player's fields
do not collide with any field. Changes are kept per selected race.
The dashed red ring is the field as laid, before sweeping and decay. A field that loses mines to mines destroy mines gets
an orange ring at its size before the collision with arrows pointing in to its size after; for another player's field a
predicted field collides with, the size after is a dashed orange ring and its hover panel shows the predicted loss.
Predictions also feed the Mine Layering overlay.
While the dialog is open, the laying set up in it is previewed on the map as a fainter hatched circle with a dashed edge,
simulated together with the laid predictions (replacing the one being edited), so changing the race, mine type, torps
or location updates it straight away. Its hover panel is marked PREVIEW.
Sweeping is predicted from your own ships on a mine sweep mission and your starbases. Other players' ships (allies
sharing updates included) only sweep when you choose to assume that allied ships sweep, or pick races whose ships
are all assumed to sweep (unseen beams count as the best beam, so this is a worst case for the field).
Your ships whose path crosses a predicted enemy field get a warning like NU's minefield warning, with the odds of
hitting mines in the predicted fields (ships move after laying, sweeping and decay, so the final field size counts)
and the combined odds together with the current enemy fields the predictions leave unchanged.

Sweep planning:
The "Plan Sweepers" button opens a dialog like the mine laying one, where you pick the sweeping race (player), the beam
type and count (and fighters for the Colonies), where the sweeper is (a grid square or a ship, picked on the map) and
whose minefields it sweeps: every player except allies by default (same team, or the sweeping race giving them safe
passage). "Add Sweeper" adds it to this turn's simulation, swept with the host's rules after your ships' sweeping
(beams sweep 4x normal / 3x web mines, normal fields from 5 ly outside, fighters 20 units each within 100 ly, ion storms
block beams). A ship given a planned sweep is left out of the visible sweepers so it does not sweep twice.
A field that loses mines to planned sweepers gets a cyan ring at its size before them with arrows pointing in to its size
after; planned sweepers show as cyan markers (with a dotted 100 ly ring for fighters). The sweeping feeds the mine laying
predictions, mines destroy mines and the predicted minefield warnings, and its hover panel shows the predicted loss.
While the dialog is open the sweeper set up in it is previewed the same way.

Laying estimate:
The hover panel of a minefield that grew (or appeared) last turn shows how many mines were laid into it and the
torpedo types and counts that lay exactly that many from one ship. It works back from the field's size now: undo
decay, add back what your and allied (sharing updates) ships on a mine sweep mission and your sweeping starbases
swept, then take off the field's size last turn. Ships sweep before moving, so their positions from when last turn
was loaded are used. This needs last turn to have been loaded with the plugin, so the sizes and positions are known.

Change log:
1.0    Initial release [2026-10-18]
1.1    Mine laying prediction [2026-11-18]
1.2    Sweep planning [2026-12-12]
*/
function wrapper() { // wrapper for injection

	if (vgap.version < 3.0) {
		console.log("MineLayering plugin requires at least NU version 3.0. Plugin disabled.");
		return;
	}

	var plugin_version = 1.2;

	//map button icon: white mine inside a red "no" circle with a slash
	var hide_mines_icon = "data:image/svg+xml," + encodeURIComponent(
		"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'>" +
		"<g stroke='#FFFFFF' stroke-width='1.6' stroke-linecap='round'>" +
		"<path d='M12 5.5V18.5M5.5 12H18.5M7.4 7.4L16.6 16.6M16.6 7.4L7.4 16.6'/>" +
		"</g>" +
		"<circle cx='12' cy='12' r='4.2' fill='#FFFFFF'/>" +
		"<circle cx='12' cy='12' r='10' fill='none' stroke='#FF2020' stroke-width='2'/>" +
		"<path d='M4.9 4.9L19.1 19.1' stroke='#FF2020' stroke-width='2' stroke-linecap='round'/>" +
		"</svg>");

	//map button icon: eight arrows expanding from a centre point out to a red circle
	var predict_mines_arrow = "<path d='M12 9.6V4.7M10.3 6.4L12 4.7L13.7 6.4'/>";
	var predict_mines_arrows = "";
	for (var a = 0; a < 360; a += 45)
		predict_mines_arrows += "<g transform='rotate(" + a + " 12 12)'>" + predict_mines_arrow + "</g>";
	var predict_mines_icon = "data:image/svg+xml," + encodeURIComponent(
		"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'>" +
		"<g fill='none' stroke='#FFFFFF' stroke-width='1.3' stroke-linecap='round' stroke-linejoin='round'>" + predict_mines_arrows + "</g>" +
		"<circle cx='12' cy='12' r='1.5' fill='#FFFFFF'/>" +
		"<circle cx='12' cy='12' r='10' fill='none' stroke='#FF2020' stroke-width='1.8'/>" +
		"</svg>");

	//map button icon: a white mine under a cyan radar sweep inside a cyan circle
	var plan_sweep_icon = "data:image/svg+xml," + encodeURIComponent(
		"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'>" +
		"<path d='M12 12L12 2A10 10 0 0 1 21.51 8.91Z' fill='#40C0FF' fill-opacity='0.45'/>" +
		"<g stroke='#FFFFFF' stroke-width='1.3' stroke-linecap='round'>" +
		"<path d='M12 7.5V16.5M7.5 12H16.5M8.8 8.8L15.2 15.2M15.2 8.8L8.8 15.2'/>" +
		"</g>" +
		"<circle cx='12' cy='12' r='3' fill='#FFFFFF'/>" +
		"<path d='M12 12L21.51 8.91' stroke='#40C0FF' stroke-width='1.5' stroke-linecap='round'/>" +
		"<circle cx='12' cy='12' r='10' fill='none' stroke='#40C0FF' stroke-width='1.8'/>" +
		"</svg>");

	console.log("MineLayering plugin version: v" + plugin_version);

	var mineLayeringPlugin =
	{
		/**
		 * processload: executed whenever a turn is loaded, so predictions from a previous turn can be cleared
		 */
		processload: function () {
			vgap.plugins["mineLayeringPlugin"].checkTurn();
		},

		/**
		 * loaddashboard / showdashboard: leaving the map for the dashboard closes the prediction dialog
		 */
		loaddashboard: function () {
			vgap.plugins["mineLayeringPlugin"].dismissPredictDialog();
		},

		showdashboard: function () {
			vgap.plugins["mineLayeringPlugin"].dismissPredictDialog();
		},

		showsummary: function () {
		},

		/**
		 * loadmap: add the toggle button below the other map buttons
		 */
		loadmap: function () {
			var plugin = vgap.plugins["mineLayeringPlugin"];
			plugin.addPredictStyles();
			if (!plugin.mobile_version) {
				vgap.map.addMapTool("<span style=\"color:#FFFF00\">Mine Layering</span>", "ShowMinerals", function () { plugin.toggleOverlay(); });
				vgap.map.addMapTool("<span style=\"color:#FF2020\">Hide Minefields</span>", "ShowMinerals minehidemenu", function () { plugin.toggleHideMinefields(); });
				vgap.map.addMapTool("<span style=\"color:#FF2020\">Predict Mine Laying</span>", "ShowMinerals minepredictmenu", function () { plugin.togglePredictDialog(); });
				vgap.map.addMapTool("<span style=\"color:#40C0FF\">Plan Sweepers</span>", "ShowMinerals minesweepmenu", function () { plugin.toggleSweepDialog(); });
				return;
			}

			vgap.map.addMapTool("Minefield Layering", "minelayermenu", function () { plugin.toggleOverlay(); });
			vgap.map.addMapTool("Hide Minefields", "minehidemenu", function () { plugin.toggleHideMinefields(); });
			vgap.map.addMapTool("Predict Mine Laying", "minepredictmenu", function () { plugin.togglePredictDialog(); });
			vgap.map.addMapTool("Plan Sweepers", "minesweepmenu", function () { plugin.toggleSweepDialog(); });

			var head = document.getElementsByTagName('head')[0];
			if (head) {
				var newCss = document.createElement('style');
				newCss.type = "text/css";
				newCss.innerHTML = ".minepredictmenu::before { content: \"\" }";
				newCss.innerHTML += ".minepredictmenu { background-image: url(\"" + predict_mines_icon + "\") !important; background-repeat: no-repeat !important; background-position: center !important; background-size: 60% !important; }";
				newCss.innerHTML += ".minepredictmenu.minepredictactive { box-shadow: inset 0 0 0 2px #FF2020 }";
				newCss.innerHTML += ".minesweepmenu::before { content: \"\" }";
				newCss.innerHTML += ".minesweepmenu { background-image: url(\"" + plan_sweep_icon + "\") !important; background-repeat: no-repeat !important; background-position: center !important; background-size: 60% !important; }";
				newCss.innerHTML += ".minesweepmenu.minesweepactive { box-shadow: inset 0 0 0 2px #40C0FF }";
				newCss.innerHTML += ".minelayermenu::before { content: \"\\f192\"; color: #FFFFFF }";
				newCss.innerHTML += ".minelayermenu.minelayeractive::before { color: #FFFF00 }";
				newCss.innerHTML += ".minelayermenu.minelayeractive { box-shadow: inset 0 0 0 2px #FFFF00 }";
				newCss.innerHTML += ".minehidemenu::before { content: \"\" }";
				newCss.innerHTML += ".minehidemenu { background-image: url(\"" + hide_mines_icon + "\") !important; background-repeat: no-repeat !important; background-position: center !important; background-size: 55% !important; }";
				newCss.innerHTML += ".minehidemenu.minehideactive { box-shadow: inset 0 0 0 2px #FF2020 }";
				newCss.innerHTML += "#MineLayerTool { position: absolute; right: 50px; z-index: 9; padding: 4px; background: rgba(0,0,0,0.6); color: #FFFFFF; white-space: nowrap; }";
				head.appendChild(newCss);
			}
		},

		showmap: function () {
		},

		/**
		 * draw: executed after NU has drawn the starmap, so the hatching sits above all minefields
		 */
		draw: function () {
			var plugin = vgap.plugins["mineLayeringPlugin"];
			plugin.checkTurn();
			if (plugin.active)
				plugin.drawLayeringRegions();
			//predictions normally go in under the planets, paths and ships; draw them here if none of those were drawn
			plugin.drawPredictionsUnderlay(vgap.map.ctx);
			plugin.refreshDialogOutcome();
			plugin.refreshSweepDialogOutcome();
		},

		loadplanet: function () {
		},

		loadstarbase: function () {
		},

		loadship: function () {
		},

		/***************************************************************************************
		 * Custom plugin variables
		 ***************************************************************************************/

		version: plugin_version,
		mobile_version: (vgap.version >= 4.0),
		active: false,
		hideMinefields: false,
		fieldType: "normal",	//which of your field types to layer: normal, web or hidden
		fillColor: "rgba(255,255,0,0.5)",
		decayRate: 0.05,	//share of each minefield lost to decay every turn
		spanCache: null,	//layering grid squares, recomputed when the predicted minefields or field type change

		/***************************************************************************************
		 * Custom plugin methods
		 ***************************************************************************************/

		toggleOverlay: function () {
			this.setActive(!this.active);
		},

		/**
		 * Show or hide all minefields on the starmap
		 */
		toggleHideMinefields: function () {
			this.hideMinefields = !this.hideMinefields;
			$(".minehidemenu").toggleClass("minehideactive", this.hideMinefields);
			vgap.map.draw();
		},

		setActive: function (active) {
			this.active = active;
			$(".minelayermenu").toggleClass("minelayeractive", active);
			if (active && this.mobile_version)
				this.showTool();
			else
				$("#MineLayerTool").remove();
			vgap.map.draw();
		},

		/**
		 * Field type of a minefield, matching how the host groups fields when laying mines
		 */
		getFieldType: function (mf) {
			if (mf.isweb)
				return "web";
			if (mf.ishidden)
				return "hidden";
			return "normal";
		},

		/**
		 * Show a field type selector next to the toggle button when you own more than one type of field
		 */
		showTool: function () {
			var plugin = vgap.plugins["mineLayeringPlugin"];
			$("#MineLayerTool").remove();

			var types = [];
			for (var i = 0; i < vgap.minefields.length; i++) {
				var mf = vgap.minefields[i];
				var type = plugin.getFieldType(mf);
				if (mf.ownerid == vgap.player.id && types.indexOf(type) < 0)
					types.push(type);
			}
			if (types.length < 2)
				return;

			var tool = $("<div id='MineLayerTool'>Layer: </div>");
			var select = $("<select></select>").appendTo(tool);
			for (var t = 0; t < types.length; t++) {
				$("<option></option>").val(types[t]).text(types[t].charAt(0).toUpperCase() + types[t].substring(1) + " mines").prop("selected", types[t] == plugin.fieldType).appendTo(select);
			}
			select.on("change", function () {
				plugin.fieldType = $(this).val();
				vgap.map.draw();
			});

			//keep interaction with the tool from reaching the starmap and the NU hotkeys
			tool.on("mousedown mousemove click touchstart touchmove keydown", function (e) { e.stopPropagation(); });

			tool.appendTo("#MapControls");
			var button = $(".minelayermenu").first();
			if (button.length)
				tool.css("top", button.position().top + "px");
		},

		/**
		 * Your minefields as they will be when mines are laid next turn. Host order is mine laying, sweeping,
		 * decay, ..., movement, so a ship moving into position this turn lays next turn against fields that have
		 * taken this turn's mine laying (the client's own prediction) and one round of decay.
		 * @return      list of {x, y, radius, type}
		 */
		getNextTurnMinefields: function () {
			this.checkTurn();
			//include the mine laying predicted with the Predict Mine Laying tool
			var predicted = this.simulateLaying(this.predictions).fields;

			var fields = [];
			for (var i = 0; i < predicted.length; i++) {
				var mf = predicted[i];
				if (mf.ownerid != vgap.player.id)
					continue;
				var units = Math.floor(mf.units * (1 - this.decayRate));
				var radius = vgap.minefieldRadius(units);
				if (radius > 0)
					fields.push({ x: mf.x, y: mf.y, radius: radius, type: this.getFieldType(mf) });
			}
			return fields;
		},

		/**
		 * All minefields once this turn's mine laying is done, as the client predicts it from your (and allied) ships'
		 * orders. The fields are copies, safe to change.
		 * @return      list of {id, ownerid, x, y, isweb, ishidden, units, radius}
		 */
		getThisTurnMinefields: function (excludeShipIds) {
			var predicted = null;
			//ships given a predicted laying in the dialog are left out of the client's prediction so they do not lay twice
			var excluded = [];
			for (var i = 0; excludeShipIds && i < excludeShipIds.length; i++) {
				var ship = excludeShipIds[i] > 0 ? vgap.getShip(excludeShipIds[i]) : null;
				if (ship && excluded.indexOf(ship) < 0)
					excluded.push(ship);
			}
			var savedAmmo = excluded.map(function (s) { return s.ammo; });
			try {
				excluded.forEach(function (s) { s.ammo = 0; });
				if (typeof vgapShipScreen != "undefined" && vgapShipScreen.prototype.predictedMineLaying) {
					//the ship argument only matters for its own torp count, so a dummy ship lays nothing extra
					predicted = vgapShipScreen.prototype.predictedMineLaying.call(vgapShipScreen.prototype, { id: -1, ammo: 0, torpedoid: 0, friendlycode: "" }).minefields;
				}
			} catch (err) {
				console.log("MineLayering plugin: mine laying prediction failed, using current minefields. " + err);
				predicted = null;
			} finally {
				excluded.forEach(function (s, i) { s.ammo = savedAmmo[i]; });
			}
			if (!predicted)
				predicted = vgap.minefields;

			//NU's prediction clones the current fields in order without their ids (new fields come after them), so the
			//ids are taken back from the current fields by position
			var fields = [];
			for (var i = 0; i < predicted.length; i++) {
				var mf = predicted[i];
				var units = (mf.units != null) ? mf.units : mf.radius * mf.radius;
				var id = mf.id != null ? mf.id : (i < vgap.minefields.length ? vgap.minefields[i].id : 0);
				fields.push({ id: id || 0, ownerid: mf.ownerid, x: mf.x, y: mf.y, isweb: !!mf.isweb, ishidden: !!mf.ishidden, units: units, radius: vgap.minefieldRadius(units) });
			}
			return fields;
		},

		/**
		 * Work out which grid squares let a ship lay a new field next turn that overlaps one of your fields, as row spans.
		 * Same rule as the client's mine laying prediction: the mines join your closest field (by centre, first
		 * in list order on a tie) of the same type, unless the ship is outside that field.
		 * @return      {minY, maxY, rows: {y: [[x0, x1], ...]}}
		 */
		getLayeringSpans: function () {
			var fields = [];
			var maxRadius = 0;
			var nextTurn = this.getNextTurnMinefields();
			for (var i = 0; i < nextTurn.length; i++) {
				if (nextTurn[i].type == this.fieldType) {
					fields.push(nextTurn[i]);
					maxRadius = Math.max(maxRadius, nextTurn[i].radius);
				}
			}

			//ship orders change the prediction, so the cache is keyed on the predicted fields themselves
			var key = this.fieldType + "|" + fields.map(function (f) { return f.x + "," + f.y + "," + f.radius; }).join(";");
			var cache = this.spanCache;
			if (cache && cache.key == key)
				return cache;

			var rows = {};
			var minY = Infinity;
			var maxY = -Infinity;
			for (var i = 0; i < fields.length; i++) {
				minY = Math.min(minY, Math.ceil(fields[i].y - fields[i].radius));
				maxY = Math.max(maxY, Math.floor(fields[i].y + fields[i].radius));
			}

			for (var y = minY; y <= maxY; y++) {
				//x ranges of this row that lie inside one of your fields, merged
				var ranges = [];
				//the closest centre to a point inside a field is at most maxRadius away
				var candidates = [];
				for (var i = 0; i < fields.length; i++) {
					var dy = Math.abs(fields[i].y - y);
					if (dy <= fields[i].radius) {
						var half = Math.sqrt(fields[i].radius * fields[i].radius - dy * dy);
						ranges.push([Math.ceil(fields[i].x - half), Math.floor(fields[i].x + half)]);
					}
					if (dy <= maxRadius)
						candidates.push(fields[i]);
				}
				if (ranges.length == 0)
					continue;
				ranges.sort(function (a, b) { return a[0] - b[0]; });

				var spans = [];
				var lastX = -Infinity;
				for (var r = 0; r < ranges.length; r++) {
					for (var x = Math.max(ranges[r][0], lastX + 1); x <= ranges[r][1]; x++) {
						var closest = null;
						var closestDist = 10000.0;
						for (var c = 0; c < candidates.length; c++) {
							var dist = Math.dist(x, y, candidates[c].x, candidates[c].y);
							if (dist < closestDist) {
								closest = candidates[c];
								closestDist = dist;
							}
						}
						if (closest && closestDist > closest.radius) {
							var last = spans[spans.length - 1];
							if (last && last[1] == x - 1)
								last[1] = x;
							else
								spans.push([x, x]);
						}
					}
					lastX = Math.max(lastX, ranges[r][1]);
				}
				if (spans.length > 0)
					rows[y] = spans;
			}

			this.spanCache = { key: key, minY: minY, maxY: maxY, rows: rows };
			return this.spanCache;
		},

		/**
		 * Fill every grid square where a ship can lay a new field inside one of your fields
		 */
		drawLayeringRegions: function () {
			var map = vgap.map;
			var ctx = map.ctx;
			var cache = this.getLayeringSpans();

			var canvas = map.canvas;
			var fromY = Math.max(cache.minY, Math.floor(canvas.y) - 1);
			var toY = Math.min(cache.maxY, Math.ceil(canvas.y + canvas.mapheight) + 1);
			var fromX = Math.floor(canvas.x) - 1;
			var toX = Math.ceil(canvas.x + canvas.mapwidth) + 1;

			//one path for all squares so fractional squares when zoomed out do not stack their transparency
			ctx.save();
			ctx.fillStyle = this.fillColor;
			ctx.beginPath();
			for (var y = fromY; y <= toY; y++) {
				var spans = cache.rows[y];
				if (!spans)
					continue;
				for (var s = 0; s < spans.length; s++) {
					if (spans[s][1] < fromX || spans[s][0] > toX)
						continue;
					ctx.rect(map.screenX(spans[s][0] - 0.5), map.screenY(y + 0.5), (spans[s][1] - spans[s][0] + 1) * map.zoom, map.zoom);
				}
			}
			ctx.fill();
			ctx.restore();
		},

		/***************************************************************************************
		 * Mine laying prediction
		 ***************************************************************************************/

		predictions: [],	//laid predictions, simulated in order: {ownerId, isWeb, torps, torpId, x, y, shipId, label}
		predictionsTurn: null,	//"game:turn" the current predictions were made for
		turnPredictions: {},	//predictions and dialog setup of the other turns viewed, by "game:turn"
		draft: null,		//the laying being set up in the dialog, same shape as a prediction
		editingIndex: null,	//index of the prediction loaded into the dialog for updating, null when adding a new one
		pickMode: null,		//"ship" or "square" while waiting for a click on the map
		assumeAlliedSweep: false,	//treat allied players' ships with beams as mine sweeping
		sweepPlayers: {},	//player ids whose ships with beams are all treated as mine sweeping
		collisionOverrides: {},	//selected race's player id: {player id: true/false} where the user changed whether that player's fields collide
		sweepPlans: [],		//planned sweepers, swept in order: {ownerId, beams, beamId, fighters, x, y, shipId, locType, label, affects: {player id: true}}
		sweepDraft: null,	//the sweeper being set up in the sweep dialog, same shape as a plan
		sweepEditingIndex: null,	//index of the plan loaded into the sweep dialog for updating, null when adding a new one
		predictColor: "#FF2020",
		collisionColor: "#FFA020",	//mines lost to mines destroy mines
		sweepColor: "#40C0FF",	//mines lost to planned sweepers
		hatchPattern: null,
		previewHatchPattern: null,
		shipPickPixels: 16,	//how close to a ship (in screen pixels) a click must be to pick it
		squareZoom: 10,		//zoom at which NU draws the warp well squares; below it square picks snap to planets

		addPredictStyles: function () {
			var head = document.getElementsByTagName('head')[0];
			if (!head)
				return;
			var css = document.createElement('style');
			css.type = "text/css";
			css.innerHTML =
				".mpt-tool { position: absolute; top: 60px; right: 60px; z-index: 100; width: 270px; padding: 8px 10px; background: rgba(0,0,0,0.85); border: 1px solid #FF2020; border-radius: 4px; color: #FFFFFF; font-size: 12px; line-height: 1.4; }" +
				".mpt-tool .mpt-title { color: #FF4040; font-weight: bold; margin-bottom: 6px; }" +
				".mpt-tool .mpt-close { position: absolute; top: 4px; right: 8px; cursor: pointer; color: #AAAAAA; }" +
				".mpt-tool .mpt-row { display: flex; align-items: center; gap: 6px; margin: 4px 0; }" +
				".mpt-tool .mpt-row > label:first-child { width: 62px; flex: none; color: #CCCCCC; }" +
				".mpt-tool select, .mpt-tool input[type=number] { flex: 1; min-width: 0; background: #222222; color: #FFFFFF; border: 1px solid #555555; padding: 1px 2px; font-size: 12px; }" +
				".mpt-tool button { background: #333333; color: #FFFFFF; border: 1px solid #777777; border-radius: 3px; padding: 2px 8px; cursor: pointer; font-size: 12px; }" +
				".mpt-tool button:disabled { opacity: 0.4; cursor: default; }" +
				".mpt-tool button.mpt-picking { border-color: #FF2020; color: #FF6060; }" +
				".mpt-tool button.mpt-lay { border-color: #FF2020; }" +
				".mpt-tool .mpt-loc { color: #FFFF80; margin: 2px 0 4px 68px; min-height: 1.4em; }" +
				".mpt-tool .mpt-info { color: #DDDDDD; border-top: 1px solid #444444; margin-top: 6px; padding-top: 4px; min-height: 2.8em; }" +
				".mpt-tool .mpt-list { border-top: 1px solid #444444; margin-top: 6px; padding-top: 4px; max-height: 150px; overflow-y: auto; }" +
				".mpt-tool .mpt-item { display: flex; justify-content: space-between; gap: 6px; }" +
				".mpt-tool .mpt-item a { color: #FF6060; cursor: pointer; }" +
				".mpt-tool .mpt-edit { cursor: pointer; }" +
				".mpt-tool .mpt-edit:hover { color: #FFFF80; }" +
				".mpt-tool .mpt-item.mpt-editing { background: rgba(255,32,32,0.25); }" +
				".mpt-tool .mpt-cancel { display: none; }" +
				".mpt-tool .mpt-sweepdrop { position: relative; flex: 1; min-width: 0; }" +
				".mpt-tool .mpt-dropbtn { width: 100%; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; background: #222222; border-color: #555555; padding: 1px 4px; }" +
				".mpt-tool .mpt-sweeplist { display: none; position: absolute; left: 0; right: 0; top: 100%; z-index: 1; max-height: 180px; overflow-y: auto; background: #111111; border: 1px solid #555555; padding: 2px 4px; }" +
				".mpt-tool .mpt-sweeplist label { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; color: #DDDDDD; padding: 1px 0; }" +
				".mpt-tool .mpt-sweeplist label:hover { background: #333333; }" +
				".mpt-tool .mpt-sweeplist .mpt-allied { color: #80C0FF; }" +
				//the sweep planning dialog is cyan where the laying one is red
				"#MineSweepTool { border-color: #40C0FF; }" +
				"#MineSweepTool .mpt-title { color: #60D0FF; }" +
				"#MineSweepTool button.mpt-picking { border-color: #40C0FF; color: #80D8FF; }" +
				"#MineSweepTool button.mpt-lay { border-color: #40C0FF; }" +
				"#MineSweepTool .mpt-item a { color: #60D0FF; }" +
				"#MineSweepTool .mpt-item.mpt-editing { background: rgba(64,192,255,0.25); }" +
				"#MineSweepTool .mpt-sweeplist .mpt-allied { color: #80FF80; }" +
				".mpt-tool option.mpt-disabled { color: #777777; }";
			head.appendChild(css);
		},

		/**
		 * Predictions only show for the turn they were made in. When another turn is loaded (the turn ran, or a
		 * different turn is viewed) the current turn's predictions and dialog setup are put away and those of the
		 * loaded turn, if any, are brought back.
		 */
		/**
		 * "game:turn" of the turn on screen
		 */
		turnKey: function () {
			return (vgap.game ? vgap.game.id : "") + ":" + (vgap.settings ? vgap.settings.turn : "");
		},

		/**
		 * Only the predictions made for this turn: each one carries the turn it was laid in, so predictions from another
		 * turn can never be shown, whatever list they ended up in (older saves without the tag are trusted to their key)
		 */
		forTurn: function (predictions, key) {
			return (predictions || []).filter(function (p) { return p && (p.turnKey == null || p.turnKey == key); });
		},

		checkTurn: function () {
			var key = this.turnKey();
			if (this.predictionsTurn == key)
				return;

			//the assumed sweepers apply to every turn of a game, so they only change with the game
			var gameId = vgap.game ? vgap.game.id : null;
			if (this.sweepGame !== gameId) {
				this.sweepGame = gameId;
				this.loadSweepSettings();
			}

			if (this.predictionsTurn != null)
				this.turnPredictions[this.predictionsTurn] = { predictions: this.predictions, draft: this.draft, sweepPlans: this.sweepPlans, sweepDraft: this.sweepDraft };
			var stored = this.turnPredictions[key];
			this.predictions = this.forTurn(stored ? stored.predictions : this.loadSavedPredictions(key), key);
			this.draft = stored ? stored.draft : null;
			this.editingIndex = null;
			this.sweepPlans = this.forTurn(stored ? stored.sweepPlans : this.loadSavedSweeps(key), key);
			this.sweepDraft = stored ? stored.sweepDraft : null;
			this.sweepEditingIndex = null;
			this.predictionsTurn = key;
			this.predictedFieldsCache = null;
			this.spanCache = null;
			this.recordFieldHistory();

			this.pickMode = null;
			$("body").css("cursor", "");
			if ($("#MinePredictTool").length) {
				if (!this.draft)
					this.draft = this.newDraft();
				this.updateDialog();
			}
			if ($("#MineSweepTool").length) {
				if (!this.sweepDraft)
					this.sweepDraft = this.newSweepDraft();
				this.updateSweepDialog();
			}
		},

		storageKey: "mineLayeringPlugin.predictions",	//localStorage item: {"game:turn": {saved, predictions, sweeps}}
		storageDays: 60,	//saved predictions older than this are dropped

		/**
		 * All saved predictions, so they survive a browser refresh. Storage can be unavailable (private windows,
		 * blocked site data), in which case predictions just last until the page is reloaded.
		 */
		readSavedPredictions: function () {
			try {
				var all = JSON.parse(window.localStorage.getItem(this.storageKey) || "{}");
				return (all && typeof all == "object") ? all : {};
			} catch (err) {
				return {};
			}
		},

		loadSavedPredictions: function (key) {
			var entry = this.readSavedPredictions()[key];
			return (entry && entry.predictions instanceof Array) ? entry.predictions : [];
		},

		loadSavedSweeps: function (key) {
			var entry = this.readSavedPredictions()[key];
			return (entry && entry.sweeps instanceof Array) ? entry.sweeps : [];
		},

		/**
		 * Save the current turn's predictions, dropping old turns' entries
		 */
		savePredictions: function () {
			if (this.predictionsTurn == null)
				return;
			try {
				var all = this.readSavedPredictions();
				var predictions = this.forTurn(this.predictions, this.predictionsTurn);
				var sweeps = this.forTurn(this.sweepPlans, this.predictionsTurn);
				if (predictions.length > 0 || sweeps.length > 0)
					all[this.predictionsTurn] = { saved: Date.now(), predictions: predictions, sweeps: sweeps };
				else
					delete all[this.predictionsTurn];
				var cutoff = Date.now() - this.storageDays * 24 * 60 * 60 * 1000;
				for (var k in all) {
					if (!all[k] || !(all[k].saved > cutoff))
						delete all[k];
				}
				window.localStorage.setItem(this.storageKey, JSON.stringify(all));
			} catch (err) {
				console.log("MineLayering plugin: could not save predictions. " + err);
			}
		},

		sweepKey: "mineLayeringPlugin.sweeping",	//localStorage item: {game: {allied, players: {id: true}, collisions: {ownerId: {id: bool}}}}
		sweepGame: undefined,	//game the assumed sweepers were loaded for

		/**
		 * Bring back this game's assumed sweepers (allied ships and chosen races) and collision overrides
		 */
		loadSweepSettings: function () {
			this.assumeAlliedSweep = false;
			this.sweepPlayers = {};
			this.collisionOverrides = {};
			if (this.sweepGame == null)
				return;
			try {
				var all = JSON.parse(window.localStorage.getItem(this.sweepKey) || "{}");
				var entry = all && all[this.sweepGame];
				if (entry) {
					this.assumeAlliedSweep = !!entry.allied;
					this.sweepPlayers = (entry.players && typeof entry.players == "object") ? entry.players : {};
					var collisions = (entry.collisions && typeof entry.collisions == "object") ? entry.collisions : {};
					//older saves held one flat {id: bool} list; only the per selected race lists are kept
					for (var k in collisions) {
						if (collisions[k] && typeof collisions[k] == "object")
							this.collisionOverrides[k] = collisions[k];
					}
				}
			} catch (err) {
			}
		},

		saveSweepSettings: function () {
			if (this.sweepGame == null)
				return;
			try {
				var all = JSON.parse(window.localStorage.getItem(this.sweepKey) || "{}");
				if (!all || typeof all != "object")
					all = {};
				if (this.assumeAlliedSweep || Object.keys(this.sweepPlayers).length > 0 || Object.keys(this.collisionOverrides).length > 0)
					all[this.sweepGame] = { allied: this.assumeAlliedSweep, players: this.sweepPlayers, collisions: this.collisionOverrides };
				else
					delete all[this.sweepGame];
				window.localStorage.setItem(this.sweepKey, JSON.stringify(all));
			} catch (err) {
				console.log("MineLayering plugin: could not save the assumed sweepers. " + err);
			}
		},

		historyKey: "mineLayeringPlugin.fieldHistory",	//localStorage item: {game: {turn: {saved, fields: {id: [units, infoturn]}}}}
		historyTurns: 6,	//turns of minefield sizes kept per game

		readFieldHistory: function () {
			try {
				var all = JSON.parse(window.localStorage.getItem(this.historyKey) || "{}");
				return (all && typeof all == "object") ? all : {};
			} catch (err) {
				return {};
			}
		},

		/**
		 * NU only has each minefield's current size, so record the sizes of every turn loaded to show how fields changed
		 */
		recordFieldHistory: function () {
			if (!vgap.game || !vgap.settings || !vgap.minefields)
				return;
			try {
				var all = this.readFieldHistory();
				var game = all[vgap.game.id] || {};
				var fields = {};
				for (var i = 0; i < vgap.minefields.length; i++) {
					var mf = vgap.minefields[i];
					if (mf.id > 0)
						fields[mf.id] = [mf.units, mf.infoturn];
				}
				//where your and allied (sharing updates) ships start the turn: sweeping happens before movement, so
				//next turn's laying estimate sweeps from these positions
				var ships = {};
				for (var i = 0; i < (vgap.ships || []).length; i++) {
					var s = vgap.ships[i];
					if (s.id > 0 && (s.ownerid == vgap.player.id || s.allyupdate))
						ships[s.id] = [s.x, s.y];
				}
				game[vgap.settings.turn] = { saved: Date.now(), fields: fields, ships: ships };
				var turns = Object.keys(game).map(Number).sort(function (a, b) { return b - a; });
				for (var t = this.historyTurns; t < turns.length; t++)
					delete game[turns[t]];
				all[vgap.game.id] = game;
				window.localStorage.setItem(this.historyKey, JSON.stringify(all));
				this.fieldHistoryCache = null;
			} catch (err) {
				console.log("MineLayering plugin: could not record minefield sizes. " + err);
			}
		},

		fieldHistoryCache: null,

		/**
		 * How a minefield's mines changed since the last recorded turn before the one shown
		 * @return      {delta, sinceTurn} / {isNew, sinceTurn} / {stale} or null when no earlier turn is recorded
		 */
		historyGame: function () {
			var turn = vgap.settings.turn;
			var gameId = vgap.game.id;
			if (!this.fieldHistoryCache || this.fieldHistoryCache.turn != turn || this.fieldHistoryCache.gameId != gameId)
				this.fieldHistoryCache = { turn: turn, gameId: gameId, game: this.readFieldHistory()[gameId] || {}, laying: {} };
			return this.fieldHistoryCache.game;
		},

		fieldChange: function (id, units, infoturn) {
			var turn = vgap.settings.turn;
			var game = this.historyGame();
			var prevTurn = null;
			for (var t in game) {
				t = Number(t);
				if (t < turn && (prevTurn == null || t > prevTurn))
					prevTurn = t;
			}
			if (prevTurn == null)
				return null;
			if (infoturn != null && infoturn < turn)
				return { stale: true, infoturn: infoturn };
			var prev = game[prevTurn].fields[id];
			if (!prev)
				return { isNew: true, sinceTurn: prevTurn };
			return { delta: units - prev[0], sinceTurn: prevTurn };
		},

		/**
		 * One line describing a change in mines, coloured green for growth and red for loss
		 */
		describeChange: function (label, change) {
			var turn = vgap.settings.turn;
			var since = change.sinceTurn != null && change.sinceTurn < turn - 1 ? " (since turn " + change.sinceTurn + ")" : "";
			if (change.stale)
				return "<div style='color: #AAAAAA'>" + label + ": not scanned this turn</div>";
			if (change.isNew)
				return "<div style='color: #80FF80'>" + label + ": new field" + since + "</div>";
			if (change.delta == 0)
				return "<div style='color: #AAAAAA'>" + label + ": no change" + since + "</div>";
			var up = change.delta > 0;
			return "<div style='color: " + (up ? "#80FF80" : "#FF8080") + "'>" + label + ": " + (up ? "increased " : "decreased ") +
				Math.abs(change.delta) + " mines" + since + "</div>";
		},

		/**
		 * Last turn's change line for NU's hover panel of a real minefield
		 */
		fieldChangeLine: function (minefield) {
			if (!(minefield.id > 0) || !vgap.game || !vgap.settings)
				return "";
			var change = this.fieldChange(minefield.id, minefield.units, minefield.ownerid == vgap.player.id ? null : minefield.infoturn);
			return change ? this.describeChange("Last turn", change) : "";
		},

		/**
		 * Sweepers whose orders are visible (yours and allies sharing updates) that swept during last turn's host run:
		 * those on a mine sweep mission now, at the position recorded when last turn was loaded (sweeping comes before
		 * movement), and your starbases on the sweep mission
		 * @return      {sweepers: [{ownerId, x, y, beams, beamId, fighters}], approximate: true when a position was not recorded}
		 */
		getLastTurnSweepers: function (lastShips) {
			var sweepers = [];
			for (var i = 0; i < vgap.ships.length; i++) {
				var s = vgap.ships[i];
				if (s.id <= 0 || s.mission != 1 || !(s.ownerid == vgap.player.id || s.allyupdate))
					continue;
				var raceId = this.raceOf(s.ownerid);
				var hull = vgap.getHull(s.hullid);
				var beams = s.beams, beamId = s.beamid, fighters = 0;
				if (raceId == 12 && hull)	//horwasp beams
					beamId = Math.floor((s.clans / hull.cargo) * 9) + 1;
				if (raceId == 11 && s.bays > 0)
					fighters = s.ammo;
				if (!(beams > 0) && !(fighters > 0))
					continue;
				var pos = lastShips && lastShips[s.id];
				var guessed = false;
				if (!pos) {
					//a ship missing from a recorded turn was not there (built or captured since), so it did not sweep;
					//only when last turn's positions were never recorded is its current position used instead
					if (lastShips)
						continue;
					pos = [s.x, s.y];
					guessed = true;
				}
				sweepers.push({ ownerId: s.ownerid, x: pos[0], y: pos[1], beams: beams, beamId: beamId, fighters: fighters, guessed: guessed });
			}

			var starbases = vgap.mystarbases || [];
			for (var i = 0; i < starbases.length; i++) {
				var sb = starbases[i];
				if (sb.mission != 11)
					continue;
				var planet = vgap.getPlanet(sb.planetid);
				var sbBeams = Math.min(10, Math.round(Math.sqrt((planet.defense + sb.defense) / 3)));
				var sbFighters = this.hasAdvantage(planet.ownerid, 41) ? sb.fighters : 0;
				sweepers.push({ ownerId: planet.ownerid, x: planet.x, y: planet.y, beams: sbBeams, beamId: sb.beamtechlevel, fighters: sbFighters });
			}
			return { sweepers: sweepers };
		},

		/**
		 * The field's mines before last turn's decay: every size that decays to what is seen now
		 */
		undecay: function (mf) {
			var plugin = this;
			var decayed = function (u) {
				var f = { x: mf.x, y: mf.y, units: u, radius: vgap.minefieldRadius(u) };
				plugin.decayField(f);
				return f.units;
			};
			var target = mf.units;
			var lo = target, hi = target * 3 + 10;
			while (lo < hi) {
				var mid = Math.floor((lo + hi) / 2);
				if (decayed(mid) >= target)
					hi = mid;
				else
					lo = mid + 1;
			}
			var sizes = [];
			for (var u = lo; u < lo + 50 && decayed(u) == target; u++)
				sizes.push(u);
			return sizes.length ? sizes : [lo];
		},

		/**
		 * The field's mines before last turn's sweeping, given what was left after it
		 * @return      {units, swept, guessed: true when a sweeper at a guessed position swept the field}
		 */
		unsweep: function (mf, target, sweepers) {
			var units = target;
			var guessed = false;
			for (var k = 0; k < 30; k++) {
				var f = { ownerid: mf.ownerid, x: mf.x, y: mf.y, isweb: !!mf.isweb, ishidden: !!mf.ishidden, units: units, radius: vgap.minefieldRadius(units), sweptUnits: 0 };
				guessed = false;
				for (var s = 0; s < sweepers.length; s++) {
					var before = f.units;
					this.sweepField(f, sweepers[s]);
					if (sweepers[s].guessed && f.units < before)
						guessed = true;
				}
				if (f.units == target)
					break;
				units += target - f.units;
			}
			return { units: units, swept: units - target, guessed: guessed };
		},

		/**
		 * Work back from a field's size now to the mines laid into it last turn, undoing decay and the sweeping of the
		 * visible sweepers, then find the torpedo types and counts that lay exactly that many mines
		 * @return      {mines, swept, approximate, candidates: [{torp, torps}]} or null when no recent laying is seen
		 */
		estimateLaying: function (mf) {
			var turn = vgap.settings.turn;
			var game = this.historyGame();
			var cache = this.fieldHistoryCache.laying;
			var cacheKey = mf.id + ":" + mf.units;
			if (cacheKey in cache)
				return cache[cacheKey];
			cache[cacheKey] = null;

			var last = game[turn - 1];
			if (!last || !last.fields || !(mf.units > 0))
				return null;
			var foreign = mf.ownerid != vgap.player.id;
			if (foreign && mf.infoturn != null && mf.infoturn < turn)
				return null;	//not scanned this turn
			var prev = last.fields[mf.id];
			var prevUnits = 0;
			if (prev) {
				if (foreign && prev[1] != null && prev[1] < turn - 1)
					return null;	//its size last turn is not known
				prevUnits = prev[0];
			}

			var past = this.getLastTurnSweepers(last.ships);
			var laid = [];
			var swept = 0;
			var approximate = false;
			var sizes = this.undecay(mf);
			for (var i = 0; i < sizes.length; i++) {
				var before = this.unsweep(mf, sizes[i], past.sweepers);
				var mines = before.units - prevUnits;
				if (mines > 0 && laid.indexOf(mines) < 0)
					laid.push(mines);
				swept = Math.max(swept, before.swept);
				approximate = approximate || before.guessed;
			}
			if (laid.length == 0)
				return null;

			//a single ship can carry no more torps than the biggest cargo hold
			var maxCargo = 0;
			for (var i = 0; i < (vgap.hulls || []).length; i++)
				maxCargo = Math.max(maxCargo, vgap.hulls[i].cargo || 0);
			var factor = this.raceOf(mf.ownerid) == 9 ? 4 : 1;	//robots lay 4 times more
			var candidates = [];
			var torpedos = vgap.torpedos.slice().sort(function (a, b) { return b.id - a.id; });
			for (var t = 0; t < torpedos.length; t++) {
				var perTorp = vgap.mineUnitsPerTorp(torpedos[t].id) * factor;
				for (var i = 0; i < laid.length; i++) {
					var torps = laid[i] / perTorp;
					if (torps == Math.floor(torps) && (!maxCargo || torps <= maxCargo)) {
						candidates.push({ torp: torpedos[t], torps: torps, exact: true });
						break;
					}
				}
			}
			//nothing matches exactly (more than one ship, or sweeping not seen): nearest counts for the best torps
			if (candidates.length == 0) {
				for (var t = 0; t < torpedos.length && candidates.length < 1; t++) {
					var perTorp = vgap.mineUnitsPerTorp(torpedos[t].id) * factor;
					var torps = Math.round(laid[0] / perTorp);
					if (torps > 0)
						candidates.push({ torp: torpedos[t], torps: torps, exact: false });
				}
			}

			laid.sort(function (a, b) { return a - b; });
			cache[cacheKey] = { mines: laid, swept: swept, approximate: approximate, candidates: candidates, isNew: !prev };
			return cache[cacheKey];
		},

		/**
		 * Lines for NU's hover panel of a real minefield laid into last turn: the mines laid and the likely torpedos
		 */
		layingLine: function (minefield) {
			if (!(minefield.id > 0) || !vgap.game || !vgap.settings)
				return "";
			var est = this.estimateLaying(minefield);
			if (!est)
				return "";
			var mines = est.mines.length > 1 ? est.mines[0] + "-" + est.mines[est.mines.length - 1] : est.mines[0];
			var html = "<div style='color: #FFC060'>Laid last turn: " + mines + " mines" + (est.swept > 0 ? " (" + est.swept + " swept added back)" : "") + "</div>";
			//the most likely is the highest tech torp that matches: the more mines per torp, the less likely an exact
			//match is by chance (candidates are highest tech first)
			var best = est.candidates[0];
			if (best)
				html += "<div style='color: #FFC060'>Likely torps (one ship): " + (best.exact ? "" : "~") + best.torps + " x " + best.torp.name + "</div>";
			if (est.approximate)
				html += "<div style='color: #AAAAAA'>Sweeper positions last turn not recorded, current positions used</div>";
			return html;
		},

		togglePredictDialog: function () {
			if ($("#MinePredictTool").length)
				this.closePredictDialog();
			else
				this.showPredictDialog();
		},

		/**
		 * Close the dialog when leaving the map (dashboard or exiting the game): no map redraw, the map may be gone.
		 * The predictions themselves are kept.
		 */
		dismissPredictDialog: function () {
			this.pickMode = null;
			this.predictedFieldsCache = null;	//the preview goes with the dialog
			$("body").css("cursor", "");
			$("#MinePredictTool, #MineSweepTool").remove();
			$(".minepredictmenu").removeClass("minepredictactive");
			$(".minesweepmenu").removeClass("minesweepactive");
		},

		closePredictDialog: function () {
			this.setPickMode(null);
			$("#MinePredictTool").remove();
			$(".minepredictmenu").removeClass("minepredictactive");
			vgap.map.draw();
		},

		toggleSweepDialog: function () {
			if ($("#MineSweepTool").length)
				this.closeSweepDialog();
			else
				this.showSweepDialog();
		},

		closeSweepDialog: function () {
			this.setPickMode(null);
			$("#MineSweepTool").remove();
			$(".minesweepmenu").removeClass("minesweepactive");
			vgap.map.draw();
		},

		sweepDialogOpen: function () {
			return $("#MineSweepTool").length > 0;
		},

		raceOf: function (playerId) {
			return vgap.getPlayer(playerId).raceid;
		},

		/**
		 * Same as the host's best guess: your own advantages are known, other players get their race's base advantages
		 */
		hasAdvantage: function (playerId, advantageId) {
			if (playerId == vgap.player.id)
				return vgap.advActive(advantageId);
			var race = vgap.getRace(this.raceOf(playerId));
			if (!race || !race.baseadvantages)
				return false;
			return race.baseadvantages.split(",").indexOf(advantageId + "") >= 0;
		},

		maxMineUnits: function (playerId) {
			var maxUnits = 10000;
			if (this.hasAdvantage(playerId, 48)) {	//lay large minefields
				maxUnits = 22500;
				if (this.hasAdvantage(playerId, 72))	//dense minefields
					maxUnits = Number.MAX_VALUE;
			}
			return maxUnits;
		},

		/**
		 * Host SafePassage: does playerId have at least peace towards playerToId. Only relations involving you are known.
		 */
		safePassage: function (playerId, playerToId) {
			var rel;
			if (playerId == vgap.player.id) {
				rel = vgap.getRelation(playerToId);
				return !!rel && rel.relationto >= 2;
			}
			if (playerToId == vgap.player.id) {
				rel = vgap.getRelation(playerId);
				return !!rel && rel.relationfrom >= 2;
			}
			return false;
		},

		/**
		 * Are both players on the same team, as the client shows it. Team ids are 1-N in a team game and 0 otherwise.
		 */
		sameTeam: function (playerId, otherId) {
			var a = vgap.getPlayer(playerId);
			var b = vgap.getPlayer(otherId);
			return !!a && !!b && a.teamid > 0 && a.teamid == b.teamid;
		},

		/**
		 * Can the two players' fields not collide by what the client shows: same team, or safe passage both ways
		 */
		visiblyAllied: function (playerId, otherId) {
			return this.sameTeam(playerId, otherId) || (this.safePassage(playerId, otherId) && this.safePassage(otherId, playerId));
		},

		/**
		 * The race selected in the dialog (the selected ship's owner when laying from a ship), whose allies are left
		 * out of collisions by default
		 */
		collisionOwner: function () {
			return this.draft && this.draft.ownerId > 0 ? this.draft.ownerId : vgap.player.id;
		},

		/**
		 * Unless visibly allied with the selected race, a player's fields collide by default
		 */
		collisionDefault: function (playerId) {
			var owner = this.collisionOwner();
			return playerId == owner || !this.visiblyAllied(owner, playerId);
		},

		/**
		 * Is the player checked in the collisions drop down: the user's choice for the selected race, else the default
		 */
		collisionEnabled: function (playerId) {
			var overrides = this.collisionOverrides[this.collisionOwner()];
			var override = overrides ? overrides[playerId] : null;
			return override != null ? !!override : this.collisionDefault(playerId);
		},

		/**
		 * Do playerId's fields destroy otherId's when touching: both players must be checked in the collisions drop
		 * down, then host SafePassage from playerId towards otherId, and teammates never collide.
		 */
		fieldsCollide: function (playerId, otherId) {
			if (!this.collisionEnabled(playerId) || !this.collisionEnabled(otherId))
				return false;
			return !this.safePassage(playerId, otherId) && !this.sameTeam(playerId, otherId);
		},

		distance: function (x1, y1, x2, y2) {
			return vgap.getSphereDistance ? vgap.getSphereDistance(x1, y1, x2, y2) : Math.dist(x1, y1, x2, y2);
		},

		newDraft: function () {
			var torpId = 1;
			for (var i = 0; i < vgap.torpedos.length; i++)
				torpId = Math.max(torpId, vgap.torpedos[i].id);
			return { ownerId: vgap.player.id, isWeb: false, torps: 100, torpId: Math.min(torpId, 10), x: null, y: null, shipId: 0, locType: "square", label: "" };
		},

		showPredictDialog: function () {
			var plugin = this;
			//one dialog at a time, as they share the map picking
			this.dismissPredictDialog();
			if (!this.draft)
				this.draft = this.newDraft();

			var tool = $("<div id='MinePredictTool' class='mpt-tool'></div>");
			$("<div class='mpt-title'>Predict Mine Laying</div>").appendTo(tool);
			$("<span class='mpt-close' title='Close'>&#x2715;</span>").appendTo(tool).on("click", function () { plugin.closePredictDialog(); });

			var row = $("<div class='mpt-row'><label>Race</label></div>").appendTo(tool);
			var ownerSelect = $("<select class='mpt-owner'></select>").appendTo(row);
			for (var i = 0; i < vgap.players.length; i++) {
				var p = vgap.players[i];
				var race = vgap.getRace(p.raceid);
				$("<option></option>").val(p.id).text((race ? race.adjective : "?") + " - " + p.username + (p.id == vgap.player.id ? " (you)" : "")).appendTo(ownerSelect);
			}

			row = $("<div class='mpt-row'><label>Mines</label></div>").appendTo(tool);
			$("<select class='mpt-type'><option value='normal'>Normal</option><option value='web'>Web (Crystal)</option></select>").appendTo(row);

			row = $("<div class='mpt-row'><label>Torps</label></div>").appendTo(tool);
			$("<input type='number' class='mpt-torps' min='0' step='1' style='flex: 0 0 60px'/>").appendTo(row);
			var torpSelect = $("<select class='mpt-torp'></select>").appendTo(row);
			for (var t = 0; t < vgap.torpedos.length; t++) {
				var torp = vgap.torpedos[t];
				$("<option></option>").val(torp.id).text(torp.name + " (" + vgap.mineUnitsPerTorp(torp.id) + "/torp)").appendTo(torpSelect);
			}

			row = $("<div class='mpt-row'><label>Lay from</label></div>").appendTo(tool);
			$("<button class='mpt-pick-square' title='Click a grid square on the map'>Square</button>").appendTo(row).on("click", function () { plugin.setPickMode(plugin.pickMode == "square" ? null : "square"); });
			$("<button class='mpt-pick-ship' title='Click a ship on the map'>Ship</button>").appendTo(row).on("click", function () { plugin.setPickMode(plugin.pickMode == "ship" ? null : "ship"); });
			$("<div class='mpt-loc'></div>").appendTo(tool);

			//torp estimate for a foreign ship, whose cargo is hidden: max assumes its lightest mass, min its heaviest
			row = $("<div class='mpt-row mpt-estimate'><label>Estimate</label></div>").appendTo(tool);
			$("<button class='mpt-torps-max' title='Assume the lightest possible hull and weapons, leaving the most mass for torps'>Max torps</button>").appendTo(row).on("click", function () { plugin.setTorpsMode("max"); });
			$("<button class='mpt-torps-min' title='Assume the heaviest possible hull and weapons, leaving the least mass for torps'>Min torps</button>").appendTo(row).on("click", function () { plugin.setTorpsMode("min"); });

			//multi select drop down of whose ships are assumed to sweep: allied ships, and other players by race
			row = $("<div class='mpt-row'><label>Sweeping</label></div>").appendTo(tool);
			var drop = $("<div class='mpt-sweepdrop'></div>").appendTo(row);
			$("<button class='mpt-dropbtn mpt-sweepbtn' title='Other players whose ships are assumed to be mine sweeping'></button>").appendTo(drop)
				.on("click", function () { tool.find(".mpt-sweeplist").not(drop.find(".mpt-sweeplist")).hide(); drop.find(".mpt-sweeplist").toggle(); });
			var list = $("<div class='mpt-sweeplist'></div>").appendTo(drop);
			$("<label><input type='checkbox' class='mpt-alliedsweep'/> Allied ships</label>").appendTo(list);
			for (var i = 0; i < vgap.players.length; i++) {
				var p = vgap.players[i];
				if (p.id == vgap.player.id)
					continue;
				var race = vgap.getRace(p.raceid);
				$("<label></label>")
					.append($("<input type='checkbox' class='mpt-sweeprace'/>").attr("data-id", p.id))
					.append(document.createTextNode(" " + (race ? race.adjective : "Player " + p.id) + " (" + p.username + ")"))
					.appendTo(list);
			}
			//multi select drop down of whose fields take part in mines destroy mines: everyone by default except
			//players visibly allied with you (same team, or safe passage both ways)
			row = $("<div class='mpt-row'><label>Collisions</label></div>").appendTo(tool);
			var collideDrop = $("<div class='mpt-sweepdrop'></div>").appendTo(row);
			$("<button class='mpt-dropbtn mpt-collidebtn' title='Players whose minefields destroy other minefields where they touch'></button>").appendTo(collideDrop)
				.on("click", function () { tool.find(".mpt-sweeplist").not(collideDrop.find(".mpt-sweeplist")).hide(); collideDrop.find(".mpt-sweeplist").toggle(); });
			var collideList = $("<div class='mpt-sweeplist'></div>").appendTo(collideDrop);
			for (var i = 0; i < vgap.players.length; i++) {
				var p = vgap.players[i];
				$("<label></label>")
					.append($("<input type='checkbox' class='mpt-collideplayer'/>").attr("data-id", p.id))
					.append(document.createTextNode(" " + this.raceName(p.id) + " (" + p.username + ")" + (p.id == vgap.player.id ? " (you)" : "")))
					.append($("<span class='mpt-allied'></span>"))
					.appendTo(collideList);
			}

			//clicking elsewhere in the dialog closes the lists
			tool.on("click", function (e) {
				var inside = $(e.target).closest(".mpt-sweepdrop");
				tool.find(".mpt-sweeplist").not(inside.find(".mpt-sweeplist")).hide();
			});

			$("<div class='mpt-info'></div>").appendTo(tool);

			row = $("<div class='mpt-row' style='justify-content: flex-end; margin-top: 6px'></div>").appendTo(tool);
			$("<button class='mpt-cancel'>Cancel Edit</button>").appendTo(row).on("click", function () { plugin.resetDraft(); });
			$("<button class='mpt-clear'>Clear All</button>").appendTo(row).on("click", function () { plugin.clearPredictions(); });
			$("<button class='mpt-lay'>Lay Minefield</button>").appendTo(row).on("click", function () { plugin.layPrediction(); });

			$("<div class='mpt-list'></div>").appendTo(tool);

			tool.on("change input", "select:not(.mpt-shipchoice), input", function () { plugin.readDialog(); });
			tool.on("change", ".mpt-shipchoice", function () {
				var ship = vgap.getShip(parseInt($(this).val()));
				if (ship) {
					plugin.useShip(ship);
					plugin.updateDialog();
					vgap.map.draw();
				}
			});
			tool.on("click", ".mpt-remove", function () { plugin.removePrediction(parseInt($(this).attr("data-index"))); });
			tool.on("click", ".mpt-edit", function () { plugin.editPrediction(parseInt($(this).attr("data-index"))); });

			//keep interaction with the dialog from reaching the starmap and the NU hotkeys
			tool.on("mousedown mouseup mousemove click touchstart touchend touchmove keydown keyup keypress wheel", function (e) { e.stopPropagation(); });

			tool.appendTo("#PlanetsContainer");
			$(".minepredictmenu").addClass("minepredictactive");
			this.updateDialog();
			vgap.map.draw();
		},

		/**
		 * Copy the dialog inputs into the draft
		 */
		readDialog: function () {
			var tool = $("#MinePredictTool");
			var draft = this.draft;
			var oldOwnerId = draft.ownerId;
			draft.ownerId = parseInt(tool.find(".mpt-owner").val());
			draft.isWeb = tool.find(".mpt-type").val() == "web" && this.raceOf(draft.ownerId) == 7;
			draft.torps = Math.max(0, parseInt(tool.find(".mpt-torps").val()) || 0);
			var oldTorpId = draft.torpId;
			draft.torpId = parseInt(tool.find(".mpt-torp").val()) || 1;
			this.assumeAlliedSweep = tool.find(".mpt-alliedsweep").is(":checked");
			var sweepPlayers = {};
			tool.find(".mpt-sweeprace:checked").each(function () { sweepPlayers[$(this).attr("data-id")] = true; });
			this.sweepPlayers = sweepPlayers;
			//the collision checkboxes belong to the selected race: when it changes they still show the old race's
			//choices, so they are not read and get the new race's instead. Only players that differ from the default
			//are kept, so the defaults follow alliances as they change.
			if (draft.ownerId == oldOwnerId) {
				var overrides = {};
				var plugin = this;
				tool.find(".mpt-collideplayer").each(function () {
					var id = parseInt($(this).attr("data-id"));
					var checked = $(this).is(":checked");
					if (checked != plugin.collisionDefault(id))
						overrides[id] = checked;
				});
				if (Object.keys(overrides).length > 0)
					this.collisionOverrides[draft.ownerId] = overrides;
				else
					delete this.collisionOverrides[draft.ownerId];
			}
			this.saveSweepSettings();

			//a foreign ship's torp estimate assumes a launcher of the chosen type when its own type is not visible
			var ship = draft.locType == "ship" && draft.torpsNote && draft.torpId != oldTorpId ? vgap.getShip(draft.shipId) : null;
			if (ship && !(ship.torpedoid > 0)) {
				this.useShip(ship);
				this.updateDialog();
				vgap.map.draw();
				return;
			}
			this.updateDialog(true);
			vgap.map.draw();
		},

		/**
		 * Show the draft, its predicted result and the laid predictions in the dialog
		 * @param fromInput  true when called from an input change, so the inputs are not rewritten while typing
		 */
		updateDialog: function (fromInput) {
			var tool = $("#MinePredictTool");
			if (!tool.length)
				return;
			var draft = this.draft;
			var isCrystal = this.raceOf(draft.ownerId) == 7;

			if (!fromInput) {
				tool.find(".mpt-owner").val(draft.ownerId);
				tool.find(".mpt-torps").val(draft.torps);
				tool.find(".mpt-torp").val(draft.torpId);
				tool.find(".mpt-alliedsweep").prop("checked", this.assumeAlliedSweep);
				var sweepPlayers = this.sweepPlayers;
				tool.find(".mpt-sweeprace").each(function () { $(this).prop("checked", !!sweepPlayers[$(this).attr("data-id")]); });
			}
			var plugin = this;
			//checkboxes are not typed into, so they always show the selected race's settings
			tool.find(".mpt-collideplayer").each(function () {
				var id = parseInt($(this).attr("data-id"));
				$(this).prop("checked", plugin.collisionEnabled(id));
				$(this).siblings(".mpt-allied").text(!plugin.collisionDefault(id) ? " (allied)" : "");
			});
			tool.find(".mpt-sweepbtn").text(this.describeSweepers());
			tool.find(".mpt-collidebtn").text(this.describeCollisions());

			//mines per torp for the selected race (robots lay 4 times more)
			var perTorpFactor = this.raceOf(draft.ownerId) == 9 ? 4 : 1;
			tool.find(".mpt-torp option").each(function () {
				var torp = vgap.getTorpedo(parseInt($(this).val()));
				if (torp)
					$(this).text(torp.name + " (" + (vgap.mineUnitsPerTorp(torp.id) * perTorpFactor) + "/torp" + (perTorpFactor > 1 ? ", Robot x4" : "") + ")");
			});
			tool.find(".mpt-type option[value=web]").prop("disabled", !isCrystal);
			tool.find(".mpt-type").val(draft.isWeb ? "web" : "normal");

			tool.find(".mpt-pick-square").toggleClass("mpt-picking", this.pickMode == "square");
			tool.find(".mpt-pick-ship").toggleClass("mpt-picking", this.pickMode == "ship");

			var loc = tool.find(".mpt-loc");
			if (this.pickMode == "square")
				loc.text("Click a square on the map...");
			else if (this.pickMode == "ship")
				loc.text("Click a ship on the map...");
			else if (draft.locType == "ship" && draft.shipChoices && draft.shipChoices.length > 1) {
				//several ships on the square: let the user choose which one lays
				loc.empty();
				var select = $("<select class='mpt-shipchoice' style='width: 100%'></select>").appendTo(loc);
				for (var i = 0; i < draft.shipChoices.length; i++) {
					var ship = vgap.getShip(draft.shipChoices[i]);
					if (!ship)
						continue;
					var torpText = "";
					if (ship.ownerid == vgap.player.id || ship.allyupdate) {
						if (ship.torps > 0)
							torpText = " - " + ship.ammo + " torps";
					}
					else {
						var estimate = this.estimateTorps(ship, draft.torpId);
						if (estimate)
							torpText = " - " + (estimate.min == estimate.max ? estimate.max : estimate.min + "-" + estimate.max) + " torps";
					}
					$("<option></option>").val(ship.id).text(this.shipLabel(ship) + torpText).appendTo(select);
				}
				select.val(draft.shipId);
			}
			else
				loc.text(draft.x == null ? "Nothing selected" : draft.label);
			var hasEstimate = !this.pickMode && draft.locType == "ship" && !!draft.torpsNote;
			if (hasEstimate)
				$("<div style='color: #AAAAAA'></div>").html(draft.torpsNote).appendTo(loc);
			tool.find(".mpt-estimate").toggle(hasEstimate);
			tool.find(".mpt-torps-max").toggleClass("mpt-picking", draft.torpsMode != "min");
			tool.find(".mpt-torps-min").toggleClass("mpt-picking", draft.torpsMode == "min");

			this.refreshDialogOutcome();
		},

		/**
		 * Recalculate the draft's predicted result and the laid predictions list. Called on every map draw as well, so
		 * order changes made elsewhere (like a ship's mine sweep mission) show up straight away.
		 */
		refreshDialogOutcome: function () {
			var tool = $("#MinePredictTool");
			if (!tool.length)
				return;
			this.checkTurn();
			var draft = this.draft;
			var valid =draft.x != null && draft.torps > 0;
			var editing = this.editingIndex != null;
			tool.find(".mpt-lay").prop("disabled", !valid).text(editing ? "Update Minefield" : "Lay Minefield");
			tool.find(".mpt-cancel").toggle(editing);
			tool.find(".mpt-clear").prop("disabled", this.predictions.length == 0);
			tool.find(".mpt-title").text(editing ? "Predict Mine Laying - editing #" + (this.editingIndex + 1) : "Predict Mine Laying");

			var info = tool.find(".mpt-info");
			if (!valid)
				info.text(draft.x == null ? "Choose a square or ship to lay from." : "Enter how many torpedos to lay.");
			else {
				var withDraft = this.predictionsWithDraft();
				info.html(this.describeOutcome(this.simulateLaying(withDraft.predictions, true).results[withDraft.index]));
			}

			var list = tool.find(".mpt-list").empty().toggle(this.predictions.length > 0);
			var outcomes = this.simulateLaying(this.predictions, true).results;
			for (var i = 0; i < this.predictions.length; i++) {
				var p = this.predictions[i];
				var o = outcomes[i];
				var race = vgap.getRace(this.raceOf(p.ownerId));
				var text = (i + 1) + ". " + (race ? race.adjective : "?") + (p.isWeb ? " web" : "") + ": " + p.torps + " x " + vgap.getTorpedo(p.torpId).name + " at " + p.label + " &rarr; " + o.field.finalRadius + " ly";
				var item = $("<div class='mpt-item'></div>").toggleClass("mpt-editing", i === this.editingIndex).appendTo(list);
				$("<span class='mpt-edit' title='Load into the dialog to change it'></span>").html(text).attr("data-index", i).appendTo(item);
				$("<a class='mpt-remove' title='Remove'>&#x2715;</a>").attr("data-index", i).appendTo(item);
			}
		},

		/**
		 * Summary of the assumed sweepers for the drop down button
		 */
		describeSweepers: function () {
			var names = [];
			if (this.assumeAlliedSweep)
				names.push("Allies");
			for (var i = 0; i < vgap.players.length; i++) {
				var p = vgap.players[i];
				if (this.sweepPlayers[p.id]) {
					var race = vgap.getRace(p.raceid);
					names.push(race ? race.adjective : "Player " + p.id);
				}
			}
			return (names.length ? names.join(", ") : "None assumed") + " ▾";
		},

		/**
		 * Summary of the collision players for the drop down button: the players whose fields do not collide
		 */
		describeCollisions: function () {
			var off = [];
			for (var i = 0; i < vgap.players.length; i++) {
				var id = vgap.players[i].id;
				if (!this.collisionEnabled(id))
					off.push(this.raceName(id));
			}
			if (off.length == vgap.players.length)
				return "None ▾";
			return (off.length ? "All except " + off.join(", ") : "All players") + " ▾";
		},

		/**
		 * One line summary of a predicted laying
		 */
		describeOutcome: function (o) {
			var field = o.field;
			var html = (o.joined ? "Joins the field at (" + field.x + ", " + field.y + ")" : "New field") + ": " + o.torpsUsed + " torps lay " + o.unitsLaid + " mines";
			if (o.capped)
				html += " <span style='color:#FFB000'>(field full)</span>";
			html += "<br/>Radius " + field.laidRadius + " ly as laid";
			if (field.sweptUnits > 0)
				html += ", " + field.sweptUnits + " swept";
			if (field.collidedUnits > 0)
				html += ", " + field.collidedUnits + " destroyed by mines";
			var steps = [];
			if (field.sweptUnits > 0)
				steps.push("sweep");
			steps.push("decay");
			if (field.collidedUnits > 0)
				steps.push("mines destroy mines");
			html += " &rarr; <b style='color:#FF6060'>" + field.finalRadius + " ly</b> after " +
				(steps.length > 1 ? steps.slice(0, -1).join(", ") + " and " : "") + steps[steps.length - 1];
			for (var c = 0; c < field.collisions.length; c++) {
				var other = field.collisions[c].field;
				html += "<br/><span style='color: " + this.collisionColor + "'>Collides with " + this.raceName(other.ownerid) + " field at (" + other.x + ", " + other.y + "): -" +
					field.collisions[c].units + " each" + (other.finalUnits <= 0 ? ", destroys it" : "") + "</span>";
			}
			return html;
		},

		/**
		 * Set the torps from a foreign ship's estimate: "max" (lightest possible mass) or "min" (heaviest possible mass)
		 */
		setTorpsMode: function (mode) {
			var draft = this.draft;
			draft.torpsMode = mode;
			var ship = draft.locType == "ship" ? vgap.getShip(draft.shipId) : null;
			if (ship)
				this.useShip(ship);
			this.updateDialog();
			vgap.map.draw();
		},

		setPickMode: function (mode) {
			this.pickMode = mode;
			$("body").css("cursor", mode ? "crosshair" : "");
			this.updateDialog();
			this.updateSweepDialog();
		},

		/**
		 * A click on the map while picking a ship or square
		 */
		handlePickClick: function (e) {
			var map = vgap.map;
			var mx = map.x;
			var my = map.y;
			if (e && e.clientX != null && !isNaN(e.clientX)) {
				mx = map.mapX(e.clientX);
				my = map.mapY(e.clientY);
			}

			if (this.pickMode == "ship")
				this.pickShip(mx, my);
			else
				this.pickSquare(Math.round(mx), Math.round(my));

			this.setPickMode(null);
			vgap.map.draw();
		},

		/**
		 * Select the ship nearest to the click, if one is close enough on screen. Otherwise nothing is selected.
		 */
		pickShip: function (mx, my) {
			var sweeping = this.sweepDialogOpen();
			//on a tie prefer a ship that can do the job: torpedos to lay, beams to sweep
			var able = function (s) { return sweeping ? s.beams > 0 : s.torps > 0; };
			var maxDist = this.shipPickPixels / vgap.map.zoom;
			var best = null;
			var bestDist = Infinity;
			for (var i = 0; i < vgap.ships.length; i++) {
				var s = vgap.ships[i];
				if (s.id <= 0)
					continue;
				var dist = Math.dist(mx, my, s.x, s.y);
				if (dist <= maxDist && (dist < bestDist || (dist == bestDist && able(s) && !able(best)))) {
					best = s;
					bestDist = dist;
				}
			}

			var draft = sweeping ? this.sweepDraft : this.draft;
			draft.shipChoices = [];
			if (!best) {
				draft.x = null;
				draft.y = null;
				draft.shipId = 0;
				draft.label = "";
				return;
			}

			//every ship on that square, so the dialog can offer a choice between them
			for (var i = 0; i < vgap.ships.length; i++) {
				var s = vgap.ships[i];
				if (s.id > 0 && s.x == best.x && s.y == best.y)
					draft.shipChoices.push(s.id);
			}
			if (sweeping) {
				//a ship that already sweeps cannot be planned again: take the next one on the square that does not,
				//preferring one with beams
				if (this.sweepingReason(best)) {
					var plugin = this;
					var free = draft.shipChoices.map(function (id) { return vgap.getShip(id); })
						.filter(function (s) { return s && !plugin.sweepingReason(s); });
					free.sort(function (a, b) { return (b.beams > 0 ? 1 : 0) - (a.beams > 0 ? 1 : 0); });
					if (free.length == 0) {
						draft.x = null;
						draft.y = null;
						draft.shipId = 0;
						draft.label = "";
						draft.sweepNote = "<span style='color: #FFB000'>Every ship there is already sweeping</span>";
						return;
					}
					best = free[0];
				}
				this.useSweepShip(best);
			}
			else
				this.useShip(best);
		},

		/**
		 * Why a ship already sweeps this turn, or null: it has a planned sweep (other than the one being edited), or it
		 * is your ship on a Mine Sweep mission, which the simulation already sweeps with
		 */
		sweepingReason: function (ship) {
			for (var i = 0; i < this.sweepPlans.length; i++) {
				if (i !== this.sweepEditingIndex && this.sweepPlans[i].shipId == ship.id)
					return "planned";
			}
			if (ship.ownerid == vgap.player.id && ship.mission == 1 && ship.neutronium > 0 && (ship.beams > 0 || (this.raceOf(ship.ownerid) == 11 && ship.bays > 0 && ship.ammo > 0)))
				return "on Mine Sweep";
			return null;
		},

		shipLabel: function (ship) {
			var race = vgap.getRace(this.raceOf(ship.ownerid));
			return "Ship " + ship.id + (ship.name ? " " + ship.name : "") + (race && ship.ownerid != vgap.player.id ? " [" + race.adjective + "]" : "");
		},

		/**
		 * Lay from this ship: take its position, owner, torpedo type and torpedos
		 */
		useShip: function (best) {
			var draft = this.draft;
			draft.x = best.x;
			draft.y = best.y;
			draft.shipId = best.id;
			draft.locType = "ship";
			draft.label = this.shipLabel(best) + " (" + best.x + ", " + best.y + ")";
			if (best.ownerid > 0)
				draft.ownerId = best.ownerid;
			if (best.torps > 0 && best.torpedoid > 0)
				draft.torpId = best.torpedoid;
			draft.torpsNote = "";
			if (best.ownerid == vgap.player.id || best.allyupdate) {
				//cargo is known
				if (best.ammo > 0)
					draft.torps = (best.ownerid == vgap.player.id && best.friendlycode != null) ? vgap.getMineLayTorps(best) : best.ammo;
			}
			else {
				var estimate = this.estimateTorps(best, draft.torpId);
				if (estimate) {
					if (draft.torpsMode != "min")
						draft.torpsMode = "max";
					draft.torps = draft.torpsMode == "min" ? estimate.min : estimate.max;
					draft.torpsNote = this.describeTorpEstimate(best, estimate);
				}
			}
			draft.isWeb = this.raceOf(draft.ownerId) == 7 && (draft.isWeb || best.mission == 8);
		},

		/**
		 * Range of torpedos a foreign ship can be carrying, from its visible mass less 1 kt of fuel to lay with and
		 * what its hull and weapons can weigh, no more than its cargo hold:
		 * - max torps: the lightest ship its known loadout allows (hull, any beams seen, and at least one launcher of
		 *   the torpedo type since it must lay mines)
		 * - min torps: the heaviest ship it can be (beams not seen are a full set of the heaviest beam, launchers not
		 *   seen fill every launcher slot, of the torpedo type since those are the torps it lays)
		 * @return      {max, min, lightMass, heavyMass, cargoLimited} or null when the mass is not visible
		 */
		estimateTorps: function (ship, torpId) {
			var hull = vgap.getHull(ship.hullid);
			if (!hull || !(ship.mass > 0))
				return null;

			var lightMass = hull.mass;
			var heavyMass = hull.mass;

			if (ship.beams > 0 && ship.beamid > 0) {
				var beam = vgap.getBeam(ship.beamid);
				if (beam) {
					lightMass += beam.mass * ship.beams;
					heavyMass += beam.mass * ship.beams;
				}
			}
			else if (hull.beams > 0) {
				var heaviestBeam = 0;
				for (var i = 0; i < (vgap.beams || []).length; i++)
					heaviestBeam = Math.max(heaviestBeam, vgap.beams[i].mass);
				heavyMass += heaviestBeam * hull.beams;
			}

			var launcher = vgap.getTorpedo(ship.torpedoid > 0 ? ship.torpedoid : torpId);
			var launcherMass = launcher ? launcher.mass : 0;
			lightMass += launcherMass * (ship.torps > 0 ? ship.torps : 1);
			heavyMass += launcherMass * (ship.torps > 0 ? ship.torps : Math.max(1, hull.launchers || 0));

			var cap = function (torps) {
				torps = Math.max(0, torps);
				return hull.cargo > 0 ? Math.min(torps, hull.cargo) : torps;
			};
			return {
				max: cap(ship.mass - lightMass - 1),
				min: cap(ship.mass - heavyMass - 1),
				lightMass: lightMass,
				heavyMass: heavyMass,
				cargoLimited: hull.cargo > 0 && ship.mass - lightMass - 1 > hull.cargo
			};
		},

		/**
		 * Description of a torp estimate, covering both ends of the range
		 */
		describeTorpEstimate: function (ship, estimate) {
			return "Torps " + (estimate.min == estimate.max ? estimate.max : estimate.min + " to " + estimate.max) + " from " + ship.mass + " kt seen" +
				"<br/>Max torps: lightest hull and weapons " + estimate.lightMass + " kt" + (estimate.cargoLimited ? ", cargo full" : "") +
				"<br/>Min torps: heaviest hull and weapons " + estimate.heavyMass + " kt";
		},

		/**
		 * Select a grid square. Unless zoomed in far enough to see the warp well squares, a square inside a planet's
		 * warp well snaps to the planet.
		 */
		pickSquare: function (x, y) {
			var planet = null;
			if (vgap.map.zoom < this.squareZoom) {
				var bestDist = 3;
				for (var i = 0; i < vgap.planets.length; i++) {
					var p = vgap.planets[i];
					if (p.debrisdisk > 0)
						continue;
					var dist = Math.dist(x, y, p.x, p.y);
					if (dist <= bestDist) {
						planet = p;
						bestDist = dist;
					}
				}
			}
			else {
				planet = vgap.planetAt(x, y);
			}

			var draft = this.sweepDialogOpen() ? this.sweepDraft : this.draft;
			draft.shipId = 0;
			draft.shipChoices = [];
			draft.torpsNote = "";
			draft.sweepNote = "";
			draft.locType = "square";
			if (planet) {
				draft.x = planet.x;
				draft.y = planet.y;
				draft.label = planet.name + " (" + planet.x + ", " + planet.y + ")";
			}
			else {
				draft.x = x;
				draft.y = y;
				draft.label = "Square (" + x + ", " + y + ")";
			}
		},

		/**
		 * The predictions with the dialog's draft in them: in place of the prediction being edited, or added at the end
		 * @return      {predictions, index of the draft}
		 */
		predictionsWithDraft: function () {
			var list = this.predictions.slice();
			if (this.editingIndex != null) {
				list[this.editingIndex] = this.draft;
				return { predictions: list, index: this.editingIndex };
			}
			list.push(this.draft);
			return { predictions: list, index: list.length - 1 };
		},

		/**
		 * Put the dialog back to its defaults, ready for a new laying. The selected race stays, as the collision
		 * settings follow it.
		 */
		resetDraft: function () {
			var ownerId = this.draft ? this.draft.ownerId : null;
			this.draft = this.newDraft();
			if (ownerId > 0)
				this.draft.ownerId = ownerId;
			this.editingIndex = null;
			this.setPickMode(null);
			vgap.map.draw();
		},

		/**
		 * Load a laid prediction into the dialog so it can be changed and updated
		 */
		editPrediction: function (index) {
			var p = this.predictions[index];
			if (!p)
				return;
			this.draft = $.extend({}, p);
			this.editingIndex = index;
			this.setPickMode(null);
			vgap.map.draw();
		},

		/**
		 * Lay the draft as a new prediction, or update the one being edited, then reset the dialog
		 */
		layPrediction: function () {
			var draft = this.draft;
			if (draft.x == null || draft.torps <= 0)
				return;
			this.checkTurn();
			var laid = $.extend({}, draft, { turnKey: this.predictionsTurn });
			if (this.editingIndex != null && this.editingIndex < this.predictions.length)
				this.predictions[this.editingIndex] = laid;
			else
				this.predictions.push(laid);
			this.savePredictions();
			this.resetDraft();
		},

		removePrediction: function (index) {
			this.predictions.splice(index, 1);
			if (this.editingIndex === index) {
				//the one being edited is gone: what is in the dialog becomes a new laying
				this.editingIndex = null;
			}
			else if (this.editingIndex != null && this.editingIndex > index)
				this.editingIndex--;
			this.savePredictions();
			this.updateDialog();
			vgap.map.draw();
		},

		clearPredictions: function () {
			this.predictions = [];
			this.editingIndex = null;
			this.savePredictions();
			this.updateDialog();
			vgap.map.draw();
		},

		/***************************************************************************************
		 * Sweep planning
		 ***************************************************************************************/

		/**
		 * By default a sweeper sweeps every other player's fields except those it would not sweep for being allied:
		 * same team, or the sweeping race gives them safe passage
		 */
		sweepAffectDefault: function (ownerId, playerId) {
			return playerId != ownerId && !this.sameTeam(ownerId, playerId) && !this.safePassage(ownerId, playerId);
		},

		defaultSweepAffects: function (ownerId) {
			var affects = {};
			for (var i = 0; i < vgap.players.length; i++) {
				var id = vgap.players[i].id;
				if (this.sweepAffectDefault(ownerId, id))
					affects[id] = true;
			}
			return affects;
		},

		bestBeamId: function () {
			var beamId = 1;
			for (var i = 0; i < (vgap.beams || []).length; i++)
				beamId = Math.max(beamId, vgap.beams[i].id);
			return Math.min(beamId, 10);
		},

		newSweepDraft: function (ownerId) {
			ownerId = ownerId > 0 ? ownerId : vgap.player.id;
			return { ownerId: ownerId, beams: 4, beamId: this.bestBeamId(), fighters: 0, x: null, y: null, shipId: 0, locType: "square", label: "", sweepNote: "", affects: this.defaultSweepAffects(ownerId) };
		},

		showSweepDialog: function () {
			var plugin = this;
			//one dialog at a time, as they share the map picking
			this.dismissPredictDialog();
			if (!this.sweepDraft)
				this.sweepDraft = this.newSweepDraft();

			var tool = $("<div id='MineSweepTool' class='mpt-tool'></div>");
			$("<div class='mpt-title'>Plan Sweepers</div>").appendTo(tool);
			$("<span class='mpt-close' title='Close'>&#x2715;</span>").appendTo(tool).on("click", function () { plugin.closeSweepDialog(); });

			var row = $("<div class='mpt-row'><label>Race</label></div>").appendTo(tool);
			var ownerSelect = $("<select class='mps-owner'></select>").appendTo(row);
			for (var i = 0; i < vgap.players.length; i++) {
				var p = vgap.players[i];
				$("<option></option>").val(p.id).text(this.raceName(p.id) + " - " + p.username + (p.id == vgap.player.id ? " (you)" : "")).appendTo(ownerSelect);
			}

			row = $("<div class='mpt-row'><label>Beams</label></div>").appendTo(tool);
			$("<input type='number' class='mps-beams' min='0' step='1' style='flex: 0 0 60px'/>").appendTo(row);
			var beamSelect = $("<select class='mps-beam'></select>").appendTo(row);
			for (var b = 0; b < (vgap.beams || []).length; b++) {
				var beam = vgap.beams[b];
				$("<option></option>").val(beam.id).text(beam.name + " (" + (beam.id * beam.id * 4) + "/beam)").appendTo(beamSelect);
			}

			//colonial fighters sweep 20 normal mines each, from up to 100 ly outside the field
			row = $("<div class='mpt-row mps-fighterrow'><label>Fighters</label></div>").appendTo(tool);
			$("<input type='number' class='mps-fighters' min='0' step='1' style='flex: 0 0 60px'/>").appendTo(row);
			$("<span style='color: #AAAAAA'>20 mines each, 100 ly reach</span>").appendTo(row);

			row = $("<div class='mpt-row'><label>Sweep at</label></div>").appendTo(tool);
			$("<button class='mpt-pick-square' title='Click a grid square on the map'>Square</button>").appendTo(row).on("click", function () { plugin.setPickMode(plugin.pickMode == "square" ? null : "square"); });
			$("<button class='mpt-pick-ship' title='Click a ship on the map'>Ship</button>").appendTo(row).on("click", function () { plugin.setPickMode(plugin.pickMode == "ship" ? null : "ship"); });
			$("<div class='mpt-loc'></div>").appendTo(tool);

			//multi select drop down of whose minefields the sweeper sweeps: everyone but allies by default
			row = $("<div class='mpt-row'><label>Sweeps</label></div>").appendTo(tool);
			var drop = $("<div class='mpt-sweepdrop'></div>").appendTo(row);
			$("<button class='mpt-dropbtn mps-affectbtn' title='Players whose minefields this sweeper sweeps'></button>").appendTo(drop)
				.on("click", function () { drop.find(".mpt-sweeplist").toggle(); });
			var list = $("<div class='mpt-sweeplist'></div>").appendTo(drop);
			for (var i = 0; i < vgap.players.length; i++) {
				var p = vgap.players[i];
				$("<label></label>")
					.append($("<input type='checkbox' class='mps-affect'/>").attr("data-id", p.id))
					.append(document.createTextNode(" " + this.raceName(p.id) + " (" + p.username + ")" + (p.id == vgap.player.id ? " (you)" : "")))
					.append($("<span class='mpt-allied'></span>"))
					.appendTo(list);
			}

			//clicking elsewhere in the dialog closes the list
			tool.on("click", function (e) {
				var inside = $(e.target).closest(".mpt-sweepdrop");
				tool.find(".mpt-sweeplist").not(inside.find(".mpt-sweeplist")).hide();
			});

			$("<div class='mpt-info'></div>").appendTo(tool);

			row = $("<div class='mpt-row' style='justify-content: flex-end; margin-top: 6px'></div>").appendTo(tool);
			$("<button class='mpt-cancel'>Cancel Edit</button>").appendTo(row).on("click", function () { plugin.resetSweepDraft(); });
			$("<button class='mpt-clear'>Clear All</button>").appendTo(row).on("click", function () { plugin.clearSweepPlans(); });
			$("<button class='mpt-lay'>Add Sweeper</button>").appendTo(row).on("click", function () { plugin.addSweepPlan(); });

			$("<div class='mpt-list'></div>").appendTo(tool);

			tool.on("change input", "select:not(.mpt-shipchoice), input", function () { plugin.readSweepDialog(); });
			tool.on("change", ".mpt-shipchoice", function () {
				var ship = vgap.getShip(parseInt($(this).val()));
				if (ship) {
					plugin.useSweepShip(ship);
					plugin.updateSweepDialog();
					vgap.map.draw();
				}
			});
			tool.on("click", ".mpt-remove", function () { plugin.removeSweepPlan(parseInt($(this).attr("data-index"))); });
			tool.on("click", ".mpt-edit", function () { plugin.editSweepPlan(parseInt($(this).attr("data-index"))); });

			//keep interaction with the dialog from reaching the starmap and the NU hotkeys
			tool.on("mousedown mouseup mousemove click touchstart touchend touchmove keydown keyup keypress wheel", function (e) { e.stopPropagation(); });

			tool.appendTo("#PlanetsContainer");
			$(".minesweepmenu").addClass("minesweepactive");
			this.updateSweepDialog();
			vgap.map.draw();
		},

		/**
		 * Copy the sweep dialog inputs into the sweep draft. A new race gets its own default players to sweep.
		 */
		readSweepDialog: function () {
			var tool = $("#MineSweepTool");
			var d = this.sweepDraft;
			var oldOwnerId = d.ownerId;
			d.ownerId = parseInt(tool.find(".mps-owner").val());
			d.beams = Math.max(0, parseInt(tool.find(".mps-beams").val()) || 0);
			d.beamId = parseInt(tool.find(".mps-beam").val()) || 1;
			d.fighters = this.raceOf(d.ownerId) == 11 ? Math.max(0, parseInt(tool.find(".mps-fighters").val()) || 0) : 0;
			if (d.ownerId != oldOwnerId)
				d.affects = this.defaultSweepAffects(d.ownerId);
			else {
				var affects = {};
				tool.find(".mps-affect:checked").each(function () {
					var id = parseInt($(this).attr("data-id"));
					if (id != d.ownerId)
						affects[id] = true;
				});
				d.affects = affects;
			}
			this.updateSweepDialog(true);
			vgap.map.draw();
		},

		/**
		 * Summary of the swept players for the drop down button
		 */
		describeSweepAffects: function (d) {
			var on = [], off = [];
			for (var i = 0; i < vgap.players.length; i++) {
				var id = vgap.players[i].id;
				if (id == d.ownerId)
					continue;
				(d.affects && d.affects[id] ? on : off).push(this.raceName(id));
			}
			if (on.length == 0)
				return "Nobody ▾";
			return (off.length == 0 ? "Everyone" : off.length < on.length ? "All except " + off.join(", ") : on.join(", ")) + " ▾";
		},

		/**
		 * Show the sweep draft, its predicted result and the added sweepers in the sweep dialog
		 * @param fromInput  true when called from an input change, so the inputs are not rewritten while typing
		 */
		updateSweepDialog: function (fromInput) {
			var tool = $("#MineSweepTool");
			if (!tool.length)
				return;
			var plugin = this;
			var d = this.sweepDraft;
			var isColonial = this.raceOf(d.ownerId) == 11;

			if (!fromInput) {
				tool.find(".mps-owner").val(d.ownerId);
				tool.find(".mps-beams").val(d.beams);
				tool.find(".mps-beam").val(d.beamId);
				tool.find(".mps-fighters").val(d.fighters);
			}
			tool.find(".mps-fighterrow").toggle(isColonial);

			//checkboxes are not typed into, so they always show the draft; the sweeping race itself is never swept
			tool.find(".mps-affect").each(function () {
				var id = parseInt($(this).attr("data-id"));
				$(this).prop("checked", !!(d.affects && d.affects[id]));
				$(this).closest("label").toggle(id != d.ownerId);
				$(this).siblings(".mpt-allied").text(!plugin.sweepAffectDefault(d.ownerId, id) ? " (allied)" : "");
			});
			tool.find(".mps-affectbtn").text(this.describeSweepAffects(d));

			tool.find(".mpt-pick-square").toggleClass("mpt-picking", this.pickMode == "square");
			tool.find(".mpt-pick-ship").toggleClass("mpt-picking", this.pickMode == "ship");

			var loc = tool.find(".mpt-loc");
			if (this.pickMode == "square")
				loc.text("Click a square on the map...");
			else if (this.pickMode == "ship")
				loc.text("Click a ship on the map...");
			else if (d.locType == "ship" && d.shipChoices && d.shipChoices.length > 1) {
				//several ships on the square: let the user choose which one sweeps
				loc.empty();
				var select = $("<select class='mpt-shipchoice' style='width: 100%'></select>").appendTo(loc);
				for (var i = 0; i < d.shipChoices.length; i++) {
					var ship = vgap.getShip(d.shipChoices[i]);
					if (!ship)
						continue;
					var beamText = ship.beams > 0 ? " - " + ship.beams + " beams" : "";
					//ships already sweeping are greyed out and cannot be chosen (the selected one stays enabled)
					var reason = ship.id != d.shipId ? this.sweepingReason(ship) : null;
					$("<option></option>").val(ship.id).text(this.shipLabel(ship) + beamText + (reason ? " (" + reason + ")" : ""))
						.prop("disabled", !!reason).toggleClass("mpt-disabled", !!reason).appendTo(select);
				}
				select.val(d.shipId);
			}
			else
				loc.text(d.x == null ? "Nothing selected" : d.label);
			if (!this.pickMode && d.sweepNote)
				$("<div style='color: #AAAAAA'></div>").html(d.sweepNote).appendTo(loc);

			this.refreshSweepDialogOutcome();
		},

		/**
		 * Recalculate the sweep draft's predicted result and the added sweepers list. Called on every map draw too.
		 */
		refreshSweepDialogOutcome: function () {
			var tool = $("#MineSweepTool");
			if (!tool.length)
				return;
			this.checkTurn();
			var d = this.sweepDraft;
			var valid = d.x != null && (d.beams > 0 || d.fighters > 0);
			var editing = this.sweepEditingIndex != null;
			tool.find(".mpt-lay").prop("disabled", !valid).text(editing ? "Update Sweeper" : "Add Sweeper");
			tool.find(".mpt-cancel").toggle(editing);
			tool.find(".mpt-clear").prop("disabled", this.sweepPlans.length == 0);
			tool.find(".mpt-title").text(editing ? "Plan Sweepers - editing #" + (this.sweepEditingIndex + 1) : "Plan Sweepers");

			var info = tool.find(".mpt-info");
			if (!valid)
				info.text(d.x == null ? "Choose a square or ship to sweep from." : "Enter how many beams" + (this.raceOf(d.ownerId) == 11 ? " or fighters" : "") + " sweep.");
			else {
				var withDraft = this.sweepPlansWithDraft();
				var sim = this.simulateLaying(this.predictions, true, withDraft.plans);
				info.html(this.describeSweepOutcome(d, sim.sweepResults[withDraft.index], sim.fields, withDraft.index));
			}

			var list = tool.find(".mpt-list").empty().toggle(this.sweepPlans.length > 0);
			if (this.sweepPlans.length == 0)
				return;
			var results = this.simulateLaying(this.predictions, true, this.sweepPlans).sweepResults;
			for (var i = 0; i < this.sweepPlans.length; i++) {
				var p = this.sweepPlans[i];
				var swept = 0;
				(results[i] || []).forEach(function (h) { swept += h.units; });
				var weapons = [];
				if (p.beams > 0) {
					var beam = vgap.getBeam(p.beamId);
					weapons.push(p.beams + " x " + (beam ? beam.name : "beam " + p.beamId));
				}
				if (this.planSweeper(p).fighters > 0)
					weapons.push(p.fighters + " fighters");
				var text = (i + 1) + ". " + this.raceName(p.ownerId) + ": " + weapons.join(" + ") + " at " + p.label + " &rarr; " + swept + " swept";
				var item = $("<div class='mpt-item'></div>").toggleClass("mpt-editing", i === this.sweepEditingIndex).appendTo(list);
				$("<span class='mpt-edit' title='Load into the dialog to change it'></span>").html(text).attr("data-index", i).appendTo(item);
				$("<a class='mpt-remove' title='Remove'>&#x2715;</a>").attr("data-index", i).appendTo(item);
			}
		},

		/**
		 * What a sweeper can sweep, and what it sweeps this turn
		 * @param hits  [{field, units}] from simulateLaying's sweepResults
		 */
		describeSweepOutcome: function (d, hits, simFields, planIndex) {
			var rates = [];
			if (d.beams > 0)
				rates.push((d.beamId * d.beamId * d.beams * 4) + " mines (" + (d.beamId * d.beamId * d.beams * 3) + " web) by beams");
			var fighters = this.planSweeper(d).fighters;
			if (fighters > 0)
				rates.push((fighters * 20) + " normal mines by fighters");
			var html = "Sweeps up to " + rates.join(", ");
			if (!hits || hits.length == 0)
				return html + "<br/><span style='color: #FFB000'>Sweeps nothing: " + this.explainNoSweep(d, simFields, planIndex) + "</span>";
			var total = 0;
			for (var i = 0; i < hits.length; i++) {
				var f = hits[i].field;
				total += hits[i].units;
				html += "<br/><span style='color: " + this.sweepColor + "'>" + this.raceName(f.ownerid) + (f.isweb ? " web" : "") + " field at (" + f.x + ", " + f.y + "): -" + hits[i].units +
					" &rarr; " + (f.finalUnits > 0 ? f.finalRadius + " ly" : "destroyed") + "</span>";
			}
			if (hits.length > 1)
				html += "<br/>" + total + " mines swept in all";
			return html;
		},

		/**
		 * Why a sweeper sweeps nothing, from the nearest other player's field (by distance to its edge)
		 */
		explainNoSweep: function (d, simFields, planIndex) {
			var sw = this.planSweeper(d);
			var fields = simFields || this.getThisTurnMinefields([]);
			var best = null, bestOutside = Infinity;
			for (var i = 0; i < fields.length; i++) {
				var f = fields[i];
				if (f.ownerid == sw.ownerId || !(f.units > 0))
					continue;
				var outside = Math.floor(this.distance(sw.x, sw.y, f.x, f.y) - f.radius);
				if (outside < bestOutside) {
					best = f;
					bestOutside = outside;
				}
			}
			if (!best)
				return "no other player's minefield is known.";
			var where = this.raceName(best.ownerid) + (best.isweb ? " web" : "") + " field at (" + best.x + ", " + best.y + "), radius " + best.radius + " (" + best.units + " mines)";
			if (best.ishidden)
				return "the nearest, " + where + ", is hidden and cannot be swept.";
			if (!sw.affects[best.ownerid])
				return "the nearest, " + where + ", belongs to " + this.raceName(best.ownerid) + ", who is not ticked in Sweeps.";
			if (this.raceOf(sw.ownerId) == 12 && this.raceOf(best.ownerid) == 12)
				return "Horwasp do not sweep Horwasp mines.";

			//the field as this sweeper finds it in host order, after the sweepers before it
			var check = best.planChecks && best.planChecks[planIndex];
			var earlier = check ? check.earlier : [];
			var sweptBefore = earlier.reduce(function (t, o) { return t + o.units; }, 0);
			var by = earlier.map(function (o) { return o.label + " (-" + o.units + ")"; }).join(", ");
			if (check && check.units <= 0)
				return "the nearest, " + where + ", is fully swept before this sweeper's turn by " + by + ".";
			var radius = check ? check.radius : best.radius;
			var outsideNow = Math.floor(this.distance(sw.x, sw.y, best.x, best.y) - radius);
			var reach = best.isweb ? 0 : 5;
			var fighterReach = sw.fighters > 0 && !best.isweb && !this.hasAdvantage(best.ownerid, 70);
			var reachText = "beams reach " + (best.isweb ? "web fields only from inside" : "5 ly outside") + (sw.fighters > 0 ? ", fighters 100 ly (normal fields only)" : "");
			if (outsideNow > reach && !(fighterReach && outsideNow <= 100)) {
				if (sweptBefore > 0 && bestOutside <= reach)
					return "the nearest, " + where + ", is in reach now, but " + by + " sweep first (host order is by ship id), shrinking it to radius " + radius +
						", which leaves this sweeper " + outsideNow + " ly outside its edge; " + reachText + ".";
				return "the nearest, " + where + ", is " + outsideNow + " ly outside its edge; " + reachText + ".";
			}
			if (sw.beams > 0 && this.insideIonStorm(best) && !fighterReach)
				return "the nearest, " + where + ", is in an ion storm, which blocks beam sweeping.";
			return "the nearest, " + where + ", is in reach (" + (check ? check.units : best.units) + " mines left at this sweeper's turn) but was not swept.";
		},

		/**
		 * Sweep from this ship: take its position, owner and weapons. Other players' beam types and fighters are
		 * hidden, so the best beam and a full set of beams are assumed where they are not seen.
		 */
		useSweepShip: function (ship) {
			var d = this.sweepDraft;
			d.x = ship.x;
			d.y = ship.y;
			d.shipId = ship.id;
			d.locType = "ship";
			d.label = this.shipLabel(ship) + " (" + ship.x + ", " + ship.y + ")";
			if (ship.ownerid > 0 && ship.ownerid != d.ownerId) {
				d.ownerId = ship.ownerid;
				d.affects = this.defaultSweepAffects(d.ownerId);
			}
			var notes = [];
			var known = ship.ownerid == vgap.player.id || ship.allyupdate;
			var hull = vgap.getHull(ship.hullid);
			var raceId = this.raceOf(d.ownerId);

			d.beams = ship.beams > 0 ? ship.beams : (!known && hull ? hull.beams || 0 : 0);
			if (!known && !(ship.beams > 0) && d.beams > 0)
				notes.push("Beams not seen, a full set assumed");
			if (ship.beamid > 0)
				d.beamId = ship.beamid;
			else if (!known && d.beams > 0) {
				d.beamId = this.bestBeamId();
				notes.push("Beam type not seen, the best beam assumed");
			}
			if (raceId == 12 && hull && d.beams > 0) {	//horwasp beams come from the clans aboard
				d.beamId = known && hull.cargo > 0 ? Math.min(10, Math.floor((ship.clans / hull.cargo) * 9) + 1) : 10;
				notes.push("Horwasp beams " + (known ? "from the clans aboard" : "assumed at their best"));
			}

			d.fighters = 0;
			if (raceId == 11 && (ship.bays > 0 || (hull && hull.fighterbays > 0))) {
				d.fighters = ship.ammo || 0;
				if (!known)
					notes.push("Fighters not seen, enter how many it carries");
			}

			if (ship.ownerid == vgap.player.id && ship.mission != 1)
				notes.push("<span style='color: #FFB000'>Set its mission to Mine Sweep for it to sweep</span>");
			if (known && !(ship.neutronium > 0))
				notes.push("<span style='color: #FFB000'>No fuel: it will not sweep</span>");
			d.sweepNote = notes.join("<br/>");
		},

		resetSweepDraft: function () {
			this.sweepDraft = this.newSweepDraft(this.sweepDraft ? this.sweepDraft.ownerId : null);
			this.sweepEditingIndex = null;
			this.setPickMode(null);
			vgap.map.draw();
		},

		editSweepPlan: function (index) {
			var p = this.sweepPlans[index];
			if (!p)
				return;
			this.sweepDraft = $.extend(true, {}, p);
			this.sweepEditingIndex = index;
			this.setPickMode(null);
			vgap.map.draw();
		},

		/**
		 * Add the sweep draft as a planned sweeper, or update the one being edited, then reset the dialog
		 */
		addSweepPlan: function () {
			var d = this.sweepDraft;
			if (d.x == null || !(d.beams > 0 || d.fighters > 0))
				return;
			this.checkTurn();
			var plan = $.extend(true, {}, d, { turnKey: this.predictionsTurn });
			if (this.sweepEditingIndex != null && this.sweepEditingIndex < this.sweepPlans.length)
				this.sweepPlans[this.sweepEditingIndex] = plan;
			else
				this.sweepPlans.push(plan);
			this.savePredictions();
			this.resetSweepDraft();
		},

		removeSweepPlan: function (index) {
			this.sweepPlans.splice(index, 1);
			if (this.sweepEditingIndex === index)
				this.sweepEditingIndex = null;
			else if (this.sweepEditingIndex != null && this.sweepEditingIndex > index)
				this.sweepEditingIndex--;
			this.savePredictions();
			this.updateSweepDialog();
			vgap.map.draw();
		},

		clearSweepPlans: function () {
			this.sweepPlans = [];
			this.sweepEditingIndex = null;
			this.savePredictions();
			this.updateSweepDialog();
			vgap.map.draw();
		},

		/**
		 * Host LayMinefield for one predicted laying
		 */
		layMines: function (fields, p) {
			var raceId = this.raceOf(p.ownerId);
			var tyield = vgap.mineUnitsPerTorp(p.torpId);
			var torps = p.torps;
			var units = torps * tyield;
			if (raceId == 9)	//robots lay 4 times more
				units *= 4;

			//join the closest field of the same owner and type if inside it
			var closest = null;
			var closestDist = Infinity;
			for (var i = 0; i < fields.length; i++) {
				var mf = fields[i];
				if (mf.ownerid == p.ownerId && mf.isweb == p.isWeb && !mf.ishidden && mf.units > 0) {
					var dist = this.distance(p.x, p.y, mf.x, mf.y);
					if (dist < closestDist) {
						closest = mf;
						closestDist = dist;
					}
				}
			}
			var field = closest;
			var joined = !!closest && closestDist <= closest.radius;
			if (!joined) {
				field = { id: 0, ownerid: p.ownerId, x: p.x, y: p.y, isweb: p.isWeb, ishidden: false, units: 0, radius: 0 };
				fields.push(field);
			}

			var prelayUnits = field.units;
			field.units += units;
			var maxUnits = Math.max(prelayUnits, this.maxMineUnits(p.ownerId));
			var capped = false;
			if (field.units > maxUnits) {
				var notLaidUnits = field.units - maxUnits;
				if (raceId == 9)
					notLaidUnits = Math.floor(notLaidUnits / 4);
				torps -= Math.floor(notLaidUnits / tyield);
				field.units = maxUnits;
				capped = true;
			}
			field.radius = vgap.minefieldRadius(field.units);

			return { field: field, joined: joined, torpsUsed: Math.max(0, torps), unitsLaid: Math.max(0, field.units - prelayUnits), capped: capped };
		},

		/**
		 * Ships and starbases that will sweep mines this turn
		 * @param excludeShipIds  ships given a planned sweep, which sweep as planned instead
		 * @return      list of {ownerId, x, y, beams, beamId, fighters}
		 */
		getSweepers: function (excludeShipIds) {
			var sweepers = [];
			for (var i = 0; i < vgap.ships.length; i++) {
				var s = vgap.ships[i];
				if (s.id <= 0 || (excludeShipIds && excludeShipIds.indexOf(s.id) >= 0))
					continue;
				var raceId = this.raceOf(s.ownerid);
				var hull = vgap.getHull(s.hullid);
				var known = s.ownerid == vgap.player.id || s.allyupdate;
				//other players' ships assumed to sweep: allied ones when that is chosen, and those of the chosen races
				var assumed = s.ownerid != vgap.player.id && ((this.assumeAlliedSweep && vgap.allied(s.ownerid)) || !!this.sweepPlayers[s.ownerid]);
				var beams = 0, beamId = 0, fighters = 0;
				//only your own ships' sweep missions count (as in NU's own prediction); other players' ships, allies
				//sharing updates included, sweep only when assumed in the Sweeping list
				if (s.ownerid != vgap.player.id && !assumed)
					continue;

				if (known) {
					//loadout and orders are visible: an assumed sweeper sweeps whatever its mission, the rest only on mine sweep
					if ((!assumed && s.mission != 1) || s.neutronium <= 0)
						continue;
					beams = s.beams;
					beamId = s.beamid;
					if (raceId == 12 && hull)	//horwasp beams
						beamId = Math.floor((s.clans / hull.cargo) * 9) + 1;
					if (raceId == 11 && s.bays > 0)
						fighters = s.ammo;
				}
				else if (assumed) {
					//missions, beam types and fighters of other players are hidden, so assume the worst
					beams = s.beams || (hull ? hull.beams : 0);
					beamId = s.beamid || 10;
					if (raceId == 12 && hull)
						beamId = 10;
					if (raceId == 11 && (s.bays > 0 || (hull && hull.fighterbays > 0)))
						fighters = s.ammo || 0;
				}
				else
					continue;

				if (beams > 0 || fighters > 0)
					sweepers.push({ shipId: s.id, ownerId: s.ownerid, x: s.x, y: s.y, beams: beams, beamId: beamId, fighters: fighters, label: this.shipLabel(s) + (assumed && (!known || s.mission != 1) ? " (assumed)" : "") });
			}

			var starbases = vgap.mystarbases || [];
			for (var i = 0; i < starbases.length; i++) {
				var sb = starbases[i];
				if (sb.mission != 11)
					continue;
				var planet = vgap.getPlanet(sb.planetid);
				var beams = Math.min(10, Math.round(Math.sqrt((planet.defense + sb.defense) / 3)));
				var fighters = this.hasAdvantage(planet.ownerid, 41) ? sb.fighters : 0;
				sweepers.push({ ownerId: planet.ownerid, x: planet.x, y: planet.y, beams: beams, beamId: sb.beamtechlevel, fighters: fighters, label: "Starbase at " + planet.name });
			}
			return sweepers;
		},

		insideIonStorm: function (field) {
			var storms = vgap.ionstorms || [];
			for (var i = 0; i < storms.length; i++) {
				if (this.distance(storms[i].x, storms[i].y, field.x, field.y) <= storms[i].radius)
					return true;
			}
			return false;
		},

		/**
		 * Host SweepMines for one sweeper against one field
		 */
		sweepField: function (field, sw) {
			if (field.units <= 0 || field.ishidden || sw.ownerId == field.ownerid)
				return;

			//out of reach checked first, as every sweeper is tried against every field
			var dist = this.distance(sw.x, sw.y, field.x, field.y);
			var distanceOutside = Math.floor(dist - field.radius);
			var distanceToSweep = distanceOutside - (field.isweb ? 0 : 5);
			if (distanceToSweep > 0 && !(sw.fighters > 0 && distanceOutside <= 100))
				return;

			//a planned sweeper sweeps the players chosen in the sweep dialog, the rest those without safe passage
			if (sw.affects) {
				if (!sw.affects[field.ownerid])
					return;
			}
			else if (this.safePassage(sw.ownerId, field.ownerid))
				return;
			if (this.raceOf(sw.ownerId) == 12 && this.raceOf(field.ownerid) == 12)	//horwasp don't sweep horwasp mines
				return;

			//colonial fighter sweeping
			if (sw.fighters > 0 && distanceOutside <= 100 && !field.isweb && !this.hasAdvantage(field.ownerid, 70)) {
				var swept = Math.min(field.units, sw.fighters * 20);
				field.units -= swept;
				field.sweptUnits += swept;
				field.radius = vgap.minefieldRadius(field.units);
			}

			//beam sweeping
			if (sw.beams > 0 && distanceToSweep <= 0 && !this.insideIonStorm(field)) {
				var swept = Math.min(field.units, sw.beamId * sw.beamId * sw.beams * (field.isweb ? 3 : 4));
				field.units -= swept;
				field.sweptUnits += swept;
				field.radius = vgap.minefieldRadius(field.units);
			}
		},

		/**
		 * Host MineDecay for one field
		 */
		decayField: function (field) {
			if (field.units <= 0)
				return;
			var inNebula = false;
			var nebulas = vgap.nebulas || [];
			for (var i = 0; i < nebulas.length; i++) {
				if (this.distance(field.x, field.y, nebulas[i].x, nebulas[i].y) < nebulas[i].radius + field.radius) {
					inNebula = true;
					break;
				}
			}
			if (field.units <= 22500)
				field.units = Math.round(field.units * (inNebula ? 0.85 : 0.95)) - 1;
			else {
				var rate = 0.05 * vgap.minefieldDensity(field.units) * (inNebula ? 3 : 1);
				field.units = Math.round(field.units * (1 - rate)) - 1;
			}
			field.units = Math.max(0, field.units);
			field.radius = vgap.minefieldRadius(field.units);
		},

		/**
		 * Simulate this turn's host run for the predicted layings: mine laying, then (optionally) sweeping and decay of
		 * the fields they touch.
		 * @param predictions   list of layings, laid in order
		 * @param withAftermath also sweep, decay and run mines destroy mines on all fields (stored on each field as
		 *                      finalUnits / finalRadius, with collidedUnits and collisions for mines destroy mines,
		 *                      and plannedSweptUnits for the planned sweepers)
		 * @param sweepPlans    planned sweepers, swept after the visible ones (default: the added sweep plans)
		 * @return      {fields: all minefields after laying, results: [{field, joined, torpsUsed, unitsLaid, capped}],
		 *              sweepResults: per sweep plan [{field, units}]}
		 */
		simulateLaying: function (predictions, withAftermath, sweepPlans) {
			if (!sweepPlans)
				sweepPlans = this.sweepPlans;
			var fields = this.getThisTurnMinefields(predictions.map(function (p) { return p.shipId; }));
			var results = [];
			for (var i = 0; i < predictions.length; i++)
				results.push(this.layMines(fields, predictions[i]));

			if (!withAftermath || (results.length == 0 && sweepPlans.length == 0))
				return { fields: fields, results: results, sweepResults: [] };

			//every field is swept and decayed, since any of them can collide with a predicted field afterwards.
			//Work on copies so the returned fields stay as laid.
			for (var i = 0; i < fields.length; i++) {
				var field = fields[i];
				field.laidRadius = field.radius;
				field.after = { ownerid: field.ownerid, x: field.x, y: field.y, isweb: field.isweb, ishidden: field.ishidden, units: field.units, radius: field.radius, sweptUnits: 0 };
			}

			//host order: ships sweep by ship id (a planned sweeper on a ship takes that ship's turn), then the planned
			//sweepers on a square, then starbases. Each sweep shrinks the field, so later sweepers can find it out of reach.
			var plannedShipIds = sweepPlans.map(function (p) { return p.shipId; }).filter(function (id) { return id > 0; });
			var order = this.getSweepers(plannedShipIds).map(function (sw) { return { sw: sw, shipId: sw.shipId || 0, plan: -1 }; });
			for (var s = 0; s < sweepPlans.length; s++)
				order.push({ sw: this.planSweeper(sweepPlans[s]), shipId: sweepPlans[s].locType == "ship" && sweepPlans[s].shipId > 0 ? sweepPlans[s].shipId : 0, plan: s });
			var rank = function (e) { return e.shipId > 0 ? 0 : (e.plan >= 0 ? 1 : 2); };
			order.forEach(function (e, n) { e.n = n; });
			order.sort(function (a, b) { return rank(a) - rank(b) || a.shipId - b.shipId || a.n - b.n; });

			for (var i = 0; i < fields.length; i++) {
				fields[i].after.plannedSweptUnits = 0;
				fields[i].after.otherSweeps = [];
				fields[i].after.planChecks = {};
			}
			var sweepResults = sweepPlans.map(function () { return []; });
			for (var o = 0; o < order.length; o++) {
				var e = order[o];
				for (var i = 0; i < fields.length; i++) {
					var after = fields[i].after;
					var before = after.units;
					//the field as this planned sweeper finds it, and who swept it before
					if (e.plan >= 0)
						after.planChecks[e.plan] = { units: before, radius: after.radius, earlier: after.otherSweeps.slice() };
					this.sweepField(after, e.sw);
					if (after.units < before) {
						if (e.plan >= 0) {
							after.plannedSweptUnits += before - after.units;
							sweepResults[e.plan].push({ field: fields[i], units: before - after.units });
						}
						else
							after.otherSweeps.push({ label: e.sw.label, units: before - after.units });
					}
				}
			}
			//the planned sweepers take the field from the size it would have without them to the size it has with them
			for (var i = 0; i < fields.length; i++) {
				var after = fields[i].after;
				after.prePlannedUnits = after.units + after.plannedSweptUnits;
				after.prePlannedRadius = vgap.minefieldRadius(after.prePlannedUnits);
			}

			for (var i = 0; i < fields.length; i++) {
				var after = fields[i].after;
				after.postPlannedRadius = after.radius;
				this.decayField(after);
				after.decayedUnits = after.units;
				after.decayedRadius = after.radius;
			}

			var collisions = this.minesDestroyMines(fields);

			for (var i = 0; i < fields.length; i++) {
				var field = fields[i];
				var after = field.after;
				field.laidUnits = field.units;
				field.decayedUnits = after.decayedUnits;
				field.preCollisionRadius = after.decayedRadius;
				field.collidedUnits = after.decayedUnits - after.units;
				field.collisions = [];
				field.finalUnits = after.units;
				field.finalRadius = after.radius;
				field.sweptUnits = after.sweptUnits;
				field.plannedSweptUnits = after.plannedSweptUnits;
				field.prePlannedRadius = after.prePlannedRadius;
				field.prePlannedUnits = after.prePlannedUnits;
				field.otherSweeps = after.otherSweeps || [];
				field.planChecks = after.planChecks || {};
				field.postPlannedRadius = after.postPlannedRadius;
			}
			for (var c = 0; c < collisions.length; c++) {
				collisions[c].a.collisions.push({ field: collisions[c].b, units: collisions[c].units });
				collisions[c].b.collisions.push({ field: collisions[c].a, units: collisions[c].units });
			}
			return { fields: fields, results: results, collisions: collisions, sweepResults: sweepResults };
		},

		/**
		 * A sweep plan as a sweeper for sweepField
		 */
		planSweeper: function (p) {
			return { ownerId: p.ownerId, x: p.x, y: p.y, beams: p.beams || 0, beamId: p.beamId || 0, fighters: this.raceOf(p.ownerId) == 11 ? (p.fighters || 0) : 0, affects: p.affects || {}, planned: true };
		},

		/**
		 * Host MinesDestroyMines, on the fields' after sweeping and decay copies (field.after). Touching normal fields
		 * of players without safe passage (and not both Horwasp) destroy each other: both lose the smaller field's
		 * mines. Web and hidden fields take no part. Players shown on the same team never collide. Other relations
		 * between two other players are not known, so they are assumed to have no safe passage. Players unchecked
		 * in the Collisions drop down take no part (see fieldsCollide).
		 * @return      list of {a, b, units}: the fields that collided and the mines each lost
		 */
		minesDestroyMines: function (fields) {
			var list = fields.filter(function (f) { return !f.isweb && !f.ishidden; });
			var live = function () { return list.filter(function (f) { return f.after.units > 0; }); };
			var collisions = [];
			var outer = live();
			for (var i = 0; i < outer.length; i++) {
				var a = outer[i];
				var inner = live();
				for (var j = 0; j < inner.length; j++) {
					var b = inner[j];
					if (a.ownerid == b.ownerid)
						continue;
					var A = a.after;
					var B = b.after;
					if (this.distance(A.x, A.y, B.x, B.y) >= A.radius + B.radius)
						continue;
					if (!this.fieldsCollide(a.ownerid, b.ownerid))
						continue;
					if (this.raceOf(a.ownerid) == 12 && this.raceOf(b.ownerid) == 12)
						continue;
					var lost = Math.min(A.units, B.units);
					A.units -= lost;
					B.units -= lost;
					A.radius = vgap.minefieldRadius(A.units);
					B.radius = vgap.minefieldRadius(B.units);
					if (lost > 0)
						collisions.push({ a: a, b: b, units: lost });
				}
			}
			return collisions;
		},

		predictedFieldsCache: null,	//predicted fields for hover scans, reset on every map draw

		/**
		 * Is the dialog's pending laying complete enough to preview on the map
		 */
		previewActive: function () {
			var draft = this.draft;
			return !!draft && draft.x != null && draft.torps > 0 && $("#MinePredictTool").length > 0;
		},

		/**
		 * The predictions shown on the map: the laid ones, plus the dialog's pending laying as a preview (in place of
		 * the prediction being edited, or added at the end)
		 * @return      {predictions, draftIndex: index of the preview, -1 when there is none}
		 */
		activePredictions: function () {
			if (!this.previewActive())
				return { predictions: this.predictions, draftIndex: -1 };
			var withDraft = this.predictionsWithDraft();
			return { predictions: withDraft.predictions, draftIndex: withDraft.index };
		},

		/**
		 * Is the sweep dialog's pending sweeper complete enough to preview on the map
		 */
		sweepPreviewActive: function () {
			var d = this.sweepDraft;
			return !!d && d.x != null && (d.beams > 0 || d.fighters > 0) && this.sweepDialogOpen();
		},

		/**
		 * The sweep plans with the sweep dialog's draft in them: in place of the plan being edited, or added at the end
		 * @return      {plans, index of the draft}
		 */
		sweepPlansWithDraft: function () {
			var list = this.sweepPlans.slice();
			if (this.sweepEditingIndex != null) {
				list[this.sweepEditingIndex] = this.sweepDraft;
				return { plans: list, index: this.sweepEditingIndex };
			}
			list.push(this.sweepDraft);
			return { plans: list, index: list.length - 1 };
		},

		/**
		 * The sweep plans shown on the map: the added ones, plus the sweep dialog's pending sweeper as a preview
		 * @return      {plans, draftIndex: index of the preview, -1 when there is none}
		 */
		activeSweepPlans: function () {
			if (!this.sweepPreviewActive())
				return { plans: this.sweepPlans, draftIndex: -1 };
			var withDraft = this.sweepPlansWithDraft();
			return { plans: withDraft.plans, draftIndex: withDraft.index };
		},

		/**
		 * Is there anything to simulate: predicted layings or planned sweepers (including the dialogs' previews)
		 */
		hasSimulation: function () {
			return this.activePredictions().predictions.length > 0 || this.activeSweepPlans().plans.length > 0;
		},

		/**
		 * The fields the predictions lay into, after this turn's sweeping and decay, each once. Cached between map
		 * draws since the hover scan asks on every mouse move; anything that changes them redraws the map.
		 */
		getPredictedFields: function () {
			return this.getPredictedSimulation().fields;
		},

		/**
		 * The predicted fields (see getPredictedFields) and the other fields changed by the predictions: those they
		 * collide with (mines destroy mines) and those the planned sweepers sweep. Cached between map draws like
		 * getPredictedFields.
		 * @return      {fields, affected, sweepers: the planned sweepers shown, sweepDraftIndex}
		 */
		getPredictedSimulation: function () {
			this.checkTurn();
			if (this.predictedFieldsCache)
				return this.predictedFieldsCache;
			var fields = [];
			var affected = [];
			var active = this.activePredictions();
			var plans = this.activeSweepPlans();
			if (active.predictions.length > 0 || plans.plans.length > 0) {
				var sim = this.simulateLaying(active.predictions, true, plans.plans);
				var results = sim.results;
				for (var i = 0; i < results.length; i++) {
					var field = results[i].field;
					if (fields.indexOf(field) < 0) {
						field.joinedId = results[i].joined && field.id > 0 ? field.id : 0;
						field.predictionCount = 0;
						field.hasPreview = false;
						fields.push(field);
					}
					field.predictionCount++;
					if (i == active.draftIndex)
						field.hasPreview = true;
				}
				var addAffected = function (other) {
					if (fields.indexOf(other) < 0 && affected.indexOf(other) < 0) {
						other.joinedId = other.id > 0 ? other.id : 0;
						other.predictionCount = 0;
						affected.push(other);
					}
				};
				//fields the planned sweepers sweep, and what those (and the predicted fields) then collide with
				for (var s = 0; s < sim.sweepResults.length; s++) {
					for (var h = 0; h < sim.sweepResults[s].length; h++) {
						var swept = sim.sweepResults[s][h].field;
						addAffected(swept);
						if (s == plans.draftIndex)
							swept.hasSweepPreview = true;
					}
				}
				var changed = fields.concat(affected);
				for (var i = 0; i < changed.length; i++) {
					for (var c = 0; c < changed[i].collisions.length; c++)
						addAffected(changed[i].collisions[c].field);
				}
			}
			this.predictedFieldsCache = { fields: fields, affected: affected, sweepers: plans.plans, sweepDraftIndex: plans.draftIndex };
			return this.predictedFieldsCache;
		},

		raceName: function (playerId) {
			var race = vgap.getRace(this.raceOf(playerId));
			return race ? race.adjective : "Player " + playerId;
		},

		/**
		 * Hover lines for a field's mines destroy mines collisions
		 */
		collisionLines: function (field) {
			var html = "";
			for (var c = 0; c < (field.collisions || []).length; c++) {
				var other = field.collisions[c].field;
				html += "<div style='color: " + this.collisionColor + "'>Mines destroy mines: -" + field.collisions[c].units + " with " +
					this.raceName(other.ownerid) + " field at (" + other.x + ", " + other.y + ")" + (other.finalUnits <= 0 ? ", destroying it" : "") + "</div>";
			}
			return html;
		},

		/**
		 * Hover line for the mines a field loses to the planned sweepers
		 */
		plannedSweepLine: function (field) {
			if (!(field.plannedSweptUnits > 0))
				return "";
			return "<div style='color: " + this.sweepColor + "'>PLANNED SWEEP: -" + field.plannedSweptUnits + " mines by planned sweepers" +
				(field.hasSweepPreview ? " (including the sweeper set up in the dialog)" : "") + "</div>";
		},

		/**
		 * Lines for NU's hover panel of a real minefield that a predicted field collides with or a planned sweeper sweeps
		 */
		predictedCollisionLine: function (minefield) {
			if (!(minefield.id > 0) || this.hideMinefields || !this.hasSimulation())
				return "";
			var affected = this.getPredictedSimulation().affected;
			for (var i = 0; i < affected.length; i++) {
				var field = affected[i];
				if (field.id == minefield.id) {
					var html = this.plannedSweepLine(field);
					if (field.collidedUnits > 0)
						html += "<div style='color: " + this.collisionColor + "'>PREDICTED: " + field.collidedUnits + " mines destroyed by mines destroy mines</div>";
					html += "<div style='color: " + (field.collidedUnits > 0 ? this.collisionColor : this.sweepColor) + "'>&rarr; " +
						field.finalUnits + " mines, radius " + field.finalRadius + " (after sweeping, decay and mines destroy mines)</div>";
					return html + this.collisionLines(field);
				}
			}
			return "";
		},

		/**
		 * Hover scan panel for a predicted minefield, styled like NU's minefield panel but marked as predicted
		 */
		predictedFieldScan: function (field, inCleared) {
			var player = vgap.getPlayer(field.ownerid);
			var race = vgap.getRace(player.raceid);
			var cls = "EnemyItem";
			var img = "https://mobile.planets.nu/img/game/minefield.png";
			if (field.ownerid == vgap.player.id) {
				cls = "MyItem";
				img = "https://mobile.planets.nu/img/game/minefield2.png";
			}
			else if (vgap.allied(field.ownerid))
				cls = "AllyItem";

			var html = "<div class='ItemSelection " + cls + "' style='border: 1px dashed " + this.predictColor + ";'>";
			html += "<img src='" + img + "'/>";
			html += "<div class='ItemTitle' style='color: #FF6060'>" + (field.hasPreview || field.hasSweepPreview ? "PREVIEW" : "PREDICTED") + (field.isweb ? " Web" : "") + " Minefield</div>";
			if (field.hasPreview)
				html += "<div style='color: #FFFF80'>Includes the laying set up in the dialog (not laid yet)</div>";
			if (inCleared) {
				var causes = [];
				if (field.plannedSweptUnits > 0)
					causes.push("planned sweepers");
				if (field.collidedUnits > 0)
					causes.push("mines destroy mines");
				html += "<div style='color: " + (field.collidedUnits > 0 ? this.collisionColor : this.sweepColor) + "'>" + (field.finalUnits > 0 ? "Area cleared" : "Field destroyed") + " by " + causes.join(" and ") + "</div>";
			}
			html += "<div>Mines: " + field.finalUnits + " (" + field.laidUnits + " as laid)</div>";
			html += "<div>Radius: " + field.finalRadius + " (" + field.laidRadius + " as laid)</div>";
			if (field.sweptUnits > 0)
				html += "<div>Swept: " + field.sweptUnits + "</div>";
			html += this.plannedSweepLine(field);
			html += this.collisionLines(field);
			if (vgap.minefieldDensity(field.finalUnits) > 1)
				html += "<div>Density: " + vgap.minefieldDensity(field.finalUnits) + "</div>";
			if (field.predictionCount > 0)
				html += "<div>" + (field.joinedId ? "Joins minefield " + field.joinedId : "New field") + (field.predictionCount > 1 ? ", " + field.predictionCount + " layings" : "") + "</div>";
			else
				html += "<div>" + (field.joinedId ? "Minefield " + field.joinedId : "Field from your ships' orders") + ", changed by the predictions</div>";

			//predicted change this turn, from the field's current size
			var current = null;
			for (var i = 0; field.joinedId && i < vgap.minefields.length; i++) {
				if (vgap.minefields[i].id == field.joinedId)
					current = vgap.minefields[i];
			}
			html += this.describeChange("This turn", { delta: field.finalUnits - (current ? current.units : 0) });
			if (current)
				html += this.fieldChangeLine(current);
			html += "<div>" + (race ? race.adjective : "?") + " (" + player.username + ")</div>";
			html += "<div style='color: #AAAAAA'>After this turn's sweeping, decay and mines destroy mines</div>";
			html += "</div>";
			return html;
		},

		/**
		 * Hatching for predicted fields; the preview of the dialog's pending laying gets a fainter one
		 */
		getHatchPattern: function (ctx, preview, color) {
			color = color || this.predictColor;
			var key = (preview ? "previewHatchPattern" : "hatchPattern") + (color == this.predictColor ? "" : color);
			if (this[key])
				return this[key];
			var size = 8;
			var canvas = document.createElement("canvas");
			canvas.width = size;
			canvas.height = size;
			var pctx = canvas.getContext("2d");
			pctx.fillStyle = colorToRGBA(color, preview ? 0.06 : 0.12);
			pctx.fillRect(0, 0, size, size);
			pctx.strokeStyle = colorToRGBA(color, preview ? 0.4 : 0.75);
			pctx.lineWidth = 1.5;
			pctx.beginPath();
			//diagonal lines, drawn past the corners so the tiles join up
			pctx.moveTo(-1, size + 1);
			pctx.lineTo(size + 1, -1);
			pctx.moveTo(-1, 1);
			pctx.lineTo(1, -1);
			pctx.moveTo(size - 1, size + 1);
			pctx.lineTo(size + 1, size - 1);
			pctx.stroke();
			this[key] = ctx.createPattern(canvas, "repeat");
			return this[key];
		},

		/**
		 * Walk a ship's path a light year at a time the way NU's mineDistance does, calling visit(x, y) for every
		 * light year travelled
		 */
		walkPath: function (x1, y1, x2, y2, visit) {
			var dx = x2 - x1;
			var dy = y2 - y1;
			var xMajor = Math.abs(dx) > Math.abs(dy);
			var majorDir = xMajor ? Math.abs(dx) : Math.abs(dy);
			var minorDir = majorDir == 0 ? 0 : Math.floor(majorDir * ((xMajor ? Math.abs(dy) : Math.abs(dx)) / majorDir) + 0.5);
			var moveChecked = 0;
			for (var majorMoved = 1; majorMoved <= majorDir; majorMoved++) {
				var minorMoved = Math.floor(majorMoved * (minorDir / majorDir) + 0.5);
				var xMove = xMajor ? majorMoved : minorMoved;
				var yMove = xMajor ? minorMoved : majorMoved;
				var xLoc = dx > 0 ? x1 + xMove : x1 - xMove;
				var yLoc = dy > 0 ? y1 + yMove : y1 - yMove;
				var totalMoved = Math.floor(this.distance(x1, y1, xLoc, yLoc));
				while (totalMoved - moveChecked > 0) {
					moveChecked++;
					visit(xLoc, yLoc);
				}
			}
		},

		/**
		 * Light years a ship's path runs through the predicted enemy minefields (at their size after this turn's
		 * sweeping and decay, since ships move after both), and through those plus the current enemy minefields
		 * the predictions leave alone
		 * @return      {regular, web, totalRegular, totalWeb} or null when no predicted enemy field is involved
		 */
		predictedMineDistance: function (ship) {
			this.checkTurn();
			if (this.predictions.length == 0 || (ship.x == ship.targetx && ship.y == ship.targety))
				return null;
			var hostile = function (ownerId) { return ownerId != vgap.player.id && !vgap.allied(ownerId); };

			var sim = this.simulateLaying(this.predictions, true);
			var results = sim.results;
			var predicted = [];
			var replacedIds = [];
			for (var i = 0; i < results.length; i++) {
				var field = results[i].field;
				if (field.id > 0 && replacedIds.indexOf(field.id) < 0)
					replacedIds.push(field.id);
				if (hostile(field.ownerid) && field.finalRadius > 0 && predicted.indexOf(field) < 0)
					predicted.push(field);
			}
			if (predicted.length == 0)
				return null;

			//current enemy fields the predictions do not lay into (NU only checks the originals, id > 0); those a
			//predicted field collides with count at their size after mines destroy mines
			var collided = {};
			for (var i = 0; i < sim.fields.length; i++) {
				if (sim.fields[i].id > 0 && (sim.fields[i].collidedUnits > 0 || sim.fields[i].plannedSweptUnits > 0))
					collided[sim.fields[i].id] = sim.fields[i];
			}
			var current = vgap.minefields.filter(function (mf) {
				return mf.id > 0 && hostile(mf.ownerid) && replacedIds.indexOf(mf.id) < 0;
			}).map(function (mf) {
				var f = collided[mf.id];
				return f ? { x: f.x, y: f.y, isweb: f.isweb, radius: f.finalRadius } : mf;
			});

			var plugin = this;
			var dist = { regular: 0, web: 0, totalRegular: 0, totalWeb: 0 };
			this.walkPath(ship.x, ship.y, ship.targetx, ship.targety, function (x, y) {
				for (var i = 0; i < predicted.length; i++) {
					if (plugin.distance(x, y, predicted[i].x, predicted[i].y) <= predicted[i].finalRadius) {
						if (predicted[i].isweb)
							dist.web++;
						else
							dist.regular++;
					}
				}
				for (var i = 0; i < current.length; i++) {
					if (plugin.distance(x, y, current[i].x, current[i].y) <= current[i].radius) {
						if (current[i].isweb)
							dist.totalWeb++;
						else
							dist.totalRegular++;
					}
				}
			});
			dist.totalRegular += dist.regular;
			dist.totalWeb += dist.web;
			return (dist.regular > 0 || dist.web > 0) ? dist : null;
		},

		/**
		 * Warnings, like NU's minefield warnings, for a ship travelling through predicted enemy minefields
		 */
		getPredictedMineWarnings: function (ship) {
			var warnings = [];
			if (vgap.isHyping && vgap.isHyping(ship))
				return warnings;
			var dist = this.predictedMineDistance(ship);
			if (!dist)
				return warnings;

			var raceid = this.raceOf(ship.ownerid);
			var hull = vgap.getHull(ship.hullid);
			var mass = hull.mass;
			if (raceid == 12)
				mass += Math.floor(ship.clans / hull.cargo * hull.mass);
			var damageText = function (damage) {
				var text = "<br/>Minehit damage: " + damage;
				if (raceid != 12 && (damage < 100 || (raceid == 2 && damage <= 150)))
					text += "&nbsp;&nbsp;(" + (damage * 5) + " supplies to repair)";
				return text;
			};
			var pct = function (p) { return (p * 100).toFixed(2) + "%"; };

			if (dist.regular > 0) {
				var hitprob = 0.01;
				if (ship.mission == 9 || (vgap.player.raceid == 3 && (ship.mission == 8 || ship.mission == 20) && hull.cancloak) && ship.damage == 0)
					hitprob = 0.005;
				var after = hitprob == 0.005 ? 0.01 : hitprob;
				var prob = vgap.mineHitProbability(dist.regular, hitprob, after);
				var message = "Ship is travelling through " + dist.regular + "ly of PREDICTED enemy minefields. Minehit probability: " + pct(prob[1]) +
					", 2 or more = " + pct(prob[2]) + ", 3 or more = " + pct(prob[3]) + ", 4 or more = " + pct(prob[4]) + ", 5 or more = " + pct(prob[5]);
				if (dist.totalRegular > dist.regular) {
					var total = vgap.mineHitProbability(dist.totalRegular, hitprob, after);
					message += "<br/>With the current enemy minefields: " + dist.totalRegular + "ly, minehit probability " + pct(total[1]) + ", 2 or more = " + pct(total[2]);
				}
				warnings.push({
					shortmessage: "Predicted minehit probability: " + Math.round(prob[1] * 100) + "%",
					message: message + damageText(Math.round(10000 / (mass + 1)))
				});
			}

			if (dist.web > 0) {
				var webProb = vgap.mineHitProbability(dist.web, 0.05, 0);
				var webMessage = "Ship is travelling through " + dist.web + "ly of PREDICTED enemy WEB minefields! Minehit probability: " + pct(webProb[1]);
				if (dist.totalWeb > dist.web)
					webMessage += "<br/>With the current enemy web minefields: " + dist.totalWeb + "ly, minehit probability " + pct(vgap.mineHitProbability(dist.totalWeb, 0.05, 0)[1]);
				warnings.push({
					shortmessage: "Predicted web minehit probability: " + Math.round(webProb[1] * 100) + "%",
					message: webMessage + damageText(Math.round(1000 / (mass + 1)))
				});
			}
			return warnings;
		},

		underlayDrawn: true,	//set false when a map draw starts, true once the predictions are drawn in that draw

		/**
		 * Draw the predictions once per map draw, at the first chance: just before NU draws the first planet,
		 * movement path or ship (all of which come after the minefields), so they sit under those
		 */
		drawPredictionsUnderlay: function (ctx) {
			if (this.underlayDrawn)
				return;
			this.underlayDrawn = true;
			try {
				this.checkTurn();
				this.drawPredictions(ctx);
			} catch (err) {
				console.log("MineLayering plugin: drawing predicted minefields failed. " + err);
			}
		},

		/**
		 * Show the mines a field loses to mines destroy mines: a circle at its size before the collision (after sweeping
		 * and decay), one at its size after, and arrows pointing in from the outer circle to the inner one. A field that
		 * is destroyed has its arrows meet at the centre.
		 * @param drawInner  also draw the inner circle (the predicted fields already show it as their hatched circle)
		 */
		drawCollision: function (ctx, field, drawInner) {
			if (field.collidedUnits > 0)
				this.drawShrink(ctx, field, field.preCollisionRadius, field.finalRadius, this.collisionColor, drawInner);
		},

		/**
		 * Show the mines a field loses to the planned sweepers the same way, in cyan: from its size before them to its
		 * size after (after decay too, unless mines destroy mines then takes over and draws the rest)
		 */
		drawPlannedSweep: function (ctx, field, drawInner) {
			if (field.plannedSweptUnits > 0)
				this.drawShrink(ctx, field, field.prePlannedRadius, field.collidedUnits > 0 ? field.postPlannedRadius : field.finalRadius, this.sweepColor, drawInner && !(field.collidedUnits > 0));
		},

		drawShrink: function (ctx, field, outerRadius, innerRadius, color, drawInner) {
			var map = vgap.map;
			var sx = map.screenX(field.x);
			var sy = map.screenY(field.y);
			var outer = outerRadius * map.zoom;
			var inner = Math.max(0, innerRadius) * map.zoom;

			ctx.save();
			ctx.strokeStyle = colorToRGBA(color, 0.9);
			ctx.lineWidth = 1.5;
			ctx.setLineDash([]);
			ctx.beginPath();
			ctx.arc(sx, sy, outer, 0, Math.PI * 2, false);
			ctx.stroke();
			if (drawInner && inner > 0) {
				ctx.setLineDash([4, 3]);
				ctx.beginPath();
				ctx.arc(sx, sy, inner, 0, Math.PI * 2, false);
				ctx.stroke();
				ctx.setLineDash([]);
			}

			//arrows only when there is room for them between the circles
			var gap = outer - inner;
			if (gap >= 6) {
				var count = outer > 60 ? 12 : 8;
				var head = Math.min(7, gap * 0.45);
				ctx.lineWidth = 1.5;
				ctx.beginPath();
				for (var k = 0; k < count; k++) {
					//offset half a step so the arrows miss the crosshair and the axes
					var angle = (k + 0.5) * Math.PI * 2 / count;
					var cos = Math.cos(angle);
					var sin = Math.sin(angle);
					var tipX = sx + cos * inner;
					var tipY = sy + sin * inner;
					ctx.moveTo(sx + cos * outer, sy + sin * outer);
					ctx.lineTo(tipX, tipY);
					//arrow head: two barbs from the tip, back towards the outer circle
					for (var side = -1; side <= 1; side += 2) {
						var barb = angle + side * Math.PI / 6;
						ctx.moveTo(tipX, tipY);
						ctx.lineTo(tipX + Math.cos(barb) * head, tipY + Math.sin(barb) * head);
					}
				}
				ctx.stroke();
			}
			ctx.restore();
		},

		/**
		 * Draw the laid predictions as red hatched circles (after sweeping and decay) with a dashed ring for the field
		 * as laid, and the dialog's pending laying as a dashed outline
		 */
		drawPredictions: function (ctx) {
			var dialogOpen = $("#MinePredictTool").length > 0;
			var draft = this.draft;
			var showDraft = dialogOpen && draft && draft.x != null;
			var sweepDraft = this.sweepDraft;
			var showSweepDraft = this.sweepDialogOpen() && sweepDraft && sweepDraft.x != null;
			var active = this.activePredictions();
			var plans = this.activeSweepPlans();
			if (active.predictions.length == 0 && plans.plans.length == 0 && !showDraft && !showSweepDraft)
				return;

			var map = vgap.map;
			if (!ctx)
				ctx = map.ctx;
			ctx.save();

			//Hide Minefields hides the predicted fields too (the pending laying's crosshair stays so the dialog is usable).
			//The pending laying is simulated with the laid predictions and its field drawn fainter with a dashed edge.
			if ((active.predictions.length > 0 || plans.plans.length > 0) && !this.hideMinefields) {
				var sim = this.getPredictedSimulation();
				//other fields the predictions change: their size before and after the planned sweepers and the collision.
				//NU still draws a swept field at its current size, so the band the planned sweepers clear is shaded
				//over, leaving the field looking the size it will be.
				for (var i = 0; i < sim.affected.length; i++) {
					var swept = sim.affected[i];
					if (swept.plannedSweptUnits > 0) {
						var cx = map.screenX(swept.x);
						var cy = map.screenY(swept.y);
						var outerR = Math.max(swept.prePlannedRadius, swept.finalRadius) * map.zoom;
						var innerR = Math.max(0, swept.finalRadius) * map.zoom;
						ctx.beginPath();
						ctx.arc(cx, cy, outerR, 0, Math.PI * 2, false);
						if (innerR > 0)
							ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
						ctx.fillStyle = "rgba(0,0,0,0.25)";
						ctx.fill("evenodd");
						ctx.fillStyle = this.getHatchPattern(ctx, true, this.sweepColor);
						ctx.fill("evenodd");
					}
					this.drawPlannedSweep(ctx, swept, true);
					this.drawCollision(ctx, sim.affected[i], true);
				}

				for (var i = 0; i < sim.fields.length; i++) {
					var field = sim.fields[i];
					var sx = map.screenX(field.x);
					var sy = map.screenY(field.y);

					if (field.finalRadius > 0) {
						ctx.fillStyle = this.getHatchPattern(ctx, field.hasPreview);
						ctx.strokeStyle = colorToRGBA(this.predictColor, 0.9);
						ctx.lineWidth = 1.5;
						ctx.setLineDash(field.hasPreview ? [6, 4] : []);
						ctx.beginPath();
						ctx.arc(sx, sy, field.finalRadius * map.zoom, 0, Math.PI * 2, false);
						ctx.closePath();
						ctx.fill();
						ctx.stroke();
					}
					//the collision ring sits at the size after sweeping and decay, so only draw the laid ring outside it
					if (field.laidRadius > field.preCollisionRadius) {
						ctx.strokeStyle = colorToRGBA(this.predictColor, 0.6);
						ctx.lineWidth = 1;
						ctx.setLineDash([4, 4]);
						ctx.beginPath();
						ctx.arc(sx, sy, field.laidRadius * map.zoom, 0, Math.PI * 2, false);
						ctx.stroke();
						ctx.setLineDash([]);
					}
					this.drawPlannedSweep(ctx, field, false);
					this.drawCollision(ctx, field, false);
					ctx.fillStyle = this.predictColor;
					ctx.beginPath();
					ctx.arc(sx, sy, 2, 0, Math.PI * 2, false);
					ctx.fill();
				}
			}

			//planned sweepers: a cyan ring on the sweeper (dashed for the dialog's preview), and a dotted ring
			//at the 100 ly reach of Colonial fighters
			for (var i = 0; i < plans.plans.length; i++) {
				var plan = plans.plans[i];
				if (plan.x == null)
					continue;
				var qx = map.screenX(plan.x);
				var qy = map.screenY(plan.y);
				ctx.strokeStyle = colorToRGBA(this.sweepColor, 0.95);
				ctx.lineWidth = 2;
				ctx.setLineDash(i == plans.draftIndex ? [3, 2] : []);
				ctx.beginPath();
				ctx.arc(qx, qy, 6, 0, Math.PI * 2, false);
				ctx.stroke();
				if (this.planSweeper(plan).fighters > 0) {
					ctx.strokeStyle = colorToRGBA(this.sweepColor, 0.5);
					ctx.lineWidth = 1;
					ctx.setLineDash([2, 4]);
					ctx.beginPath();
					ctx.arc(qx, qy, 100 * map.zoom, 0, Math.PI * 2, false);
					ctx.stroke();
				}
				ctx.setLineDash([]);
			}

			if (showSweepDraft) {
				var tx = map.screenX(sweepDraft.x);
				var ty = map.screenY(sweepDraft.y);
				ctx.strokeStyle = colorToRGBA(this.sweepColor, 0.9);
				ctx.lineWidth = 1.5;
				ctx.beginPath();
				ctx.moveTo(tx - 10, ty);
				ctx.lineTo(tx + 10, ty);
				ctx.moveTo(tx, ty - 10);
				ctx.lineTo(tx, ty + 10);
				ctx.stroke();
			}

			if (showDraft) {
				//pending laying: crosshair on the laying point and a dashed outline of the field it would make
				var px = map.screenX(draft.x);
				var py = map.screenY(draft.y);
				ctx.strokeStyle = colorToRGBA(this.predictColor, 0.9);
				ctx.lineWidth = 1.5;
				ctx.beginPath();
				ctx.moveTo(px - 8, py);
				ctx.lineTo(px + 8, py);
				ctx.moveTo(px, py - 8);
				ctx.lineTo(px, py + 8);
				ctx.stroke();
			}
			ctx.restore();
		}

	}; //end mineLayeringPlugin

	// register your plugin with NU
	vgap.registerPlugin(mineLayeringPlugin, "mineLayeringPlugin");


	vgap.plugins["mineLayeringPlugin"].oldDrawMinefield = vgapMap.prototype.drawMinefield;

	/**
	 * Overload drawMinefield so minefields can be hidden from the starmap.
	 */
	vgapMap.prototype.drawMinefield = function () {
		var plugin = vgap.plugins["mineLayeringPlugin"];
		if (plugin.hideMinefields)
			return;

		//execute the normal drawMinefield function
		plugin.oldDrawMinefield.apply(this, arguments);
	};


	/**
	 * Overload the map draw and the planet, movement path and ship drawing so the predicted minefields are drawn
	 * after NU's minefields but before (under) the first planet, path or ship
	 */
	vgap.plugins["mineLayeringPlugin"].oldMapDraw = vgapMap.prototype.draw;
	vgapMap.prototype.draw = function () {
		var plugin = vgap.plugins["mineLayeringPlugin"];
		plugin.underlayDrawn = false;
		plugin.predictedFieldsCache = null;
		try {
			return plugin.oldMapDraw.apply(this, arguments);
		} finally {
			plugin.underlayDrawn = true;
		}
	};

	["drawPlanet", "drawWaypoints", "drawShip"].forEach(function (name) {
		var original = vgapMap.prototype[name];
		vgapMap.prototype[name] = function () {
			var plugin = vgap.plugins["mineLayeringPlugin"];
			if (!plugin.underlayDrawn) {
				//the planet and ship functions take the context second, the waypoints function first
				var ctx = name == "drawWaypoints" ? arguments[0] : arguments[1];
				plugin.drawPredictionsUnderlay(ctx || this.ctx);
			}
			return original.apply(this, arguments);
		};
	});


	vgap.plugins["mineLayeringPlugin"].oldGetWarningsShip = vgaPlanets.prototype.getWarningsShip;

	/**
	 * Overload the ship warnings to add the odds of hitting mines in the predicted minefields
	 */
	vgaPlanets.prototype.getWarningsShip = function (ship) {
		var plugin = vgap.plugins["mineLayeringPlugin"];
		var warnings = plugin.oldGetWarningsShip.apply(this, arguments);
		try {
			var extra = plugin.getPredictedMineWarnings(ship);
			if (extra.length > 0) {
				//keep them next to NU's own minefield warnings, which come first apart from death path and radiation
				var at = 0;
				while (at < warnings.length && /minefield|death|radiation|ergosphere/i.test(warnings[at].message))
					at++;
				warnings.splice.apply(warnings, [at, 0].concat(extra));
			}
		} catch (err) {
			console.log("MineLayering plugin: predicted minefield warning failed. " + err);
		}
		return warnings;
	};


	vgap.plugins["mineLayeringPlugin"].oldMinefieldsAt = vgaPlanets.prototype.minefieldsAt;

	/**
	 * Overload minefieldsAt, which the hover scans use to list the minefields under the mouse, to add the predicted
	 * fields there (not while editing a level, where it is used for hit testing, or while minefields are hidden)
	 */
	vgaPlanets.prototype.minefieldsAt = function (x, y) {
		var plugin = vgap.plugins["mineLayeringPlugin"];
		var found = plugin.oldMinefieldsAt.apply(this, arguments);
		plugin.checkTurn();
		if (vgap.editmode || plugin.hideMinefields || !plugin.hasSimulation())
			return found;
		try {
			var sim = plugin.getPredictedSimulation();
			var add = function (field, collidedOnly) {
				//a field that loses mines to mines destroy mines or planned sweepers also shows over the area it loses
				var reach = Math.max(field.finalRadius, field.collidedUnits > 0 ? field.preCollisionRadius : 0, field.plannedSweptUnits > 0 ? field.prePlannedRadius : 0);
				if (!(reach > 0))
					return;
				var dist = plugin.distance(field.x, field.y, x, y);
				if (dist > reach)
					return;
				//NU already lists a real field hit by a predicted one when the mouse is over it; its panel gets the prediction
				if (collidedOnly && field.id > 0 && found.some(function (mf) { return mf.id == field.id; }))
					return;
				found.push({ isPredicted: true, field: field, inCleared: dist > field.finalRadius, id: 0, ownerid: field.ownerid, x: field.x, y: field.y, isweb: field.isweb, units: field.finalUnits, radius: field.finalRadius });
			};
			sim.fields.forEach(function (field) { add(field, false); });
			sim.affected.forEach(function (field) { add(field, true); });
		} catch (err) {
			console.log("MineLayering plugin: predicted minefield scan failed. " + err);
		}
		return found;
	};

	vgap.plugins["mineLayeringPlugin"].oldMinefieldScan = sharedContent.prototype.minefieldScan;

	/**
	 * Overload the minefield scan panel to show predicted fields as clearly predicted
	 */
	sharedContent.prototype.minefieldScan = function (minefield) {
		var plugin = vgap.plugins["mineLayeringPlugin"];
		if (minefield && minefield.isPredicted)
			return plugin.predictedFieldScan(minefield.field, minefield.inCleared);
		var html = plugin.oldMinefieldScan.apply(this, arguments);
		try {
			//add how the field changed last turn, inside the panel's closing tag
			var line = plugin.fieldChangeLine(minefield) + plugin.layingLine(minefield) + plugin.predictedCollisionLine(minefield);
			var end = html.lastIndexOf("</div>");
			if (line && end >= 0)
				html = html.substring(0, end) + line + html.substring(end);
		} catch (err) {
			console.log("MineLayering plugin: minefield change failed. " + err);
		}
		return html;
	};


	/**
	 * Clicking another map tool button closes the prediction and sweep dialogs. NU's buttons stop their clicks from
	 * bubbling, so this listens in the capture phase. Hide Minefields (often used alongside predictions), menu Back
	 * buttons and the dialogs' own buttons leave them open.
	 */
	document.addEventListener("click", function (e) {
		if (!$("#MinePredictTool, #MineSweepTool").length)
			return;
		var button = $(e.target).closest(".mapbutton");
		if (button.length && !button.is(".minepredictmenu, .minesweepmenu, .minehidemenu, .MapToolsBack")) {
			vgap.plugins["mineLayeringPlugin"].dismissPredictDialog();
			//redraw so the pending laying's crosshair and outline go too
			if (vgap.map && vgap.map.ctx)
				vgap.map.draw();
		}
	}, true);


	vgap.plugins["mineLayeringPlugin"].oldExit = vgaPlanets.prototype.exit;

	/**
	 * Overload exit so leaving the game for the main menu closes the prediction dialog
	 */
	vgaPlanets.prototype.exit = function () {
		vgap.plugins["mineLayeringPlugin"].dismissPredictDialog();
		return vgap.plugins["mineLayeringPlugin"].oldExit.apply(this, arguments);
	};


	vgap.plugins["mineLayeringPlugin"].oldClick = vgapMap.prototype.click;

	/**
	 * Overload click so picking a ship or square for the mine laying prediction takes the click instead of NU
	 */
	vgapMap.prototype.click = function (e) {
		var plugin = vgap.plugins["mineLayeringPlugin"];
		if (plugin.pickMode && $("#MinePredictTool, #MineSweepTool").length) {
			plugin.handlePickClick(e);
			return;
		}

		//execute the normal click function
		return plugin.oldClick.apply(this, arguments);
	};


	vgap.plugins["mineLayeringPlugin"].oldClearTools = vgapMap.prototype.clearTools;

	vgapMap.prototype.clearTools = function (result) {
		//the Clear (x) map tool also switches the overlay off
		var plugin = vgap.plugins["mineLayeringPlugin"];
		plugin.active = false;
		$(".minelayermenu").removeClass("minelayeractive");
		$("#MineLayerTool").remove();

		//and closes the mine laying prediction and sweep dialogs (the predictions stay until cleared in the dialogs)
		plugin.pickMode = null;
		plugin.predictedFieldsCache = null;
		$("#MinePredictTool, #MineSweepTool").remove();
		$(".minepredictmenu").removeClass("minepredictactive");
		$(".minesweepmenu").removeClass("minesweepactive");

		//execute the normal clearTools function
		plugin.oldClearTools.apply(this, arguments);
	};

} //wrapper for injection

var script = document.createElement("script");
script.type = "application/javascript";
script.textContent = "(" + wrapper + ")();";

document.body.appendChild(script);
document.body.removeChild(script);
