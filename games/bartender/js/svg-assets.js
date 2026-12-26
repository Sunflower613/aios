/**
 * 治愈系手绘风 SVG 矢量资产库 (SVG Asset Generator)
 * 严格按照参考图手绘风格：2~4px 粗黑边描线、圆润形状、高饱和暖润色彩、精致笑脸
 * 统一采用 0 -70 240 290 的扩展 viewBox，彻底避免顶部顶饰被截断，并保证严格的渲染图层顺序
 */

// 杯型物理容器几何参数 (精确定义各杯型盛液容器内腔底部、顶部、真实杯口宽度及底宽，确保流体/小料/奶盖/顶饰严丝合缝对齐)
const GLASS_PHYSICS = {
    classic: { bottom: 206, top: 26, width: 192, rimWidth: 196, bottomWidth: 188, topScale: 1.0 },
    hourglass: { bottom: 205, top: 25, width: 170, rimWidth: 192, bottomWidth: 182, topScale: 1.0 },
    martini: { bottom: 142, top: 24, width: 190, rimWidth: 196, bottomWidth: 26, topScale: 1.0 },
    sphere: { bottom: 180, top: 56, width: 138, rimWidth: 84, bottomWidth: 108, topScale: 0.86 },
    milk_carton: { bottom: 202, top: 28, width: 150, rimWidth: 150, bottomWidth: 150, topScale: 0.94 },
    tulip: { bottom: 205, top: 28, width: 160, rimWidth: 170, bottomWidth: 140, topScale: 0.96 },
    cup_medium: { bottom: 204, top: 40, width: 132, rimWidth: 132, bottomWidth: 98, topScale: 0.88 },
    cup_large: { bottom: 208, top: 20, width: 150, rimWidth: 156, bottomWidth: 136, topScale: 0.94 },
    cup_bucket: { bottom: 208, top: 32, width: 190, rimWidth: 190, bottomWidth: 160, topScale: 1.0 },
    holy_grail: { bottom: 155, top: 25, width: 170, rimWidth: 172, bottomWidth: 110, topScale: 0.96 },
    burgundy: { bottom: 140, top: 24, width: 176, rimWidth: 116, bottomWidth: 116, topScale: 0.92 },
    champagne: { bottom: 146, top: 22, width: 76, rimWidth: 74, bottomWidth: 64, topScale: 0.82 },
    flower_tea: { bottom: 158, top: 36, width: 172, rimWidth: 176, bottomWidth: 84, topScale: 0.98 },
    // 🌟 十二星座专属全新手绘杯型物理参数
    fishbowl: { bottom: 182, top: 48, width: 178, rimWidth: 144, bottomWidth: 118, topScale: 0.94 },
    ice_goblet: { bottom: 152, top: 26, width: 168, rimWidth: 176, bottomWidth: 94, topScale: 0.98 },
    wave_goblet: { bottom: 158, top: 28, width: 158, rimWidth: 168, bottomWidth: 108, topScale: 0.96 },
    lantern_coupe: { bottom: 146, top: 40, width: 186, rimWidth: 192, bottomWidth: 74, topScale: 1.0 }
};

const SVG_ASSETS = {
    // 导出物理参数供其他模块使用
    GLASS_PHYSICS,

    // 渲染完整的单体特调 SVG (核心通用方法，保证吧台、卡片、Canvas 三端层级 100% 正确且不截断)
    renderCompleteDrink: (drinkData, options = {}) => {
        const width = options.width || 240;
        const height = options.height || 270;
        const prefix = options.prefix || "stage_" + Math.random().toString(36).substring(2, 7);
        const glassType = drinkData.glassType || "classic";
        const clipId = `cupClip_${prefix}_${glassType}`;

        const physics = GLASS_PHYSICS[glassType] || GLASS_PHYSICS.classic;
        const containerBottom = physics.bottom;
        const containerTop = physics.top;
        const containerHeight = containerBottom - containerTop;

        // 解析液体层 (支持单色液体与量杯多层渐变分层液体，自动匹配目录库颜色)
        const rawLayers = (drinkData.liquids && drinkData.liquids.length > 0)
            ? drinkData.liquids
            : (drinkData.liquid ? [drinkData.liquid] : []);
        const layers = rawLayers.map(l => {
            if (l && (!l.colorTop || !l.colorBottom) && window.INGREDIENTS_CATALOG) {
                const found = window.INGREDIENTS_CATALOG.liquids.find(x => x.id === l.id);
                if (found) {
                    return { ...found, ...l };
                }
            }
            return l;
        });
        const hasLiquid = layers.length > 0;
        const totalRatio = Math.min(1.0, layers.reduce((acc, l) => acc + (l.ratio !== undefined ? l.ratio : 1.0), 0));
        const gradId = hasLiquid ? `liqGrad_${prefix}` : "";

        // 精确计算液面 Y 坐标 (无液体时在杯底，有液体时从杯底向上填充)
        let liquidY = containerBottom;
        let heightFill = 0;
        if (hasLiquid) {
            heightFill = containerHeight * totalRatio;
            liquidY = containerBottom - heightFill;
        }

        // 液体是否已满：当液体已满时取消奶盖的溢出裁剪，允许向上蓬松自然溢出；未满时使用杯内裁剪防穿壁
        const isFull = hasLiquid && (totalRatio >= 0.95 || liquidY <= containerTop + 8);
        const isPouring = !!options.isPouring;

        // 1. 液体 SVG (支持多层渐变分层、注水升起动画与动态液位高度，按各杯型容器底精准生长)
        let liquidSvg = "";
        if (hasLiquid) {
            const pourClass = isPouring ? "liquid-pouring-anim" : "";
            const topLayer = layers[layers.length - 1];
            const topWaveColor = topLayer.colorTop || topLayer.colorBottom || "#84d8ff";
            liquidSvg = `
                <g class="liquid-layer-group ${pourClass}">
                    <rect class="liquid-rect" x="0" y="${liquidY}" width="240" height="${heightFill + 15}" fill="url(#${gradId})" />
                    <path class="liquid-wave" d="M 0 ${liquidY + 2} Q 60 ${liquidY - 3}, 120 ${liquidY + 2} T 240 ${liquidY + 2} L 240 ${liquidY + 12} L 0 ${liquidY + 12} Z" fill="${topWaveColor}" opacity="0.6"/>
                    <path d="M 0 ${liquidY + 2} Q 60 ${liquidY - 3}, 120 ${liquidY + 2} T 240 ${liquidY + 2}" stroke="#222" stroke-width="2.5" fill="none" opacity="0.3"/>
                </g>
            `;
        }

        // 2. 杯内小料 SVG (冰块顶部齐平水面，仅小球类小料支持物理碰撞体积向上堆叠，独立景观小料与全杯小料独立分流)
        let itemsSvg = "";
        if (drinkData.inCupItems && drinkData.inCupItems.length > 0) {
            let innerItems = "";
            let bottomStackIndex = 0;

            // 仅小球类小料参与碰撞体积层叠 (黑糖珍珠、三色芋圆、蜜桃晶珠、多肉葡萄、柚子粒、彩雨、泥土落叶、星座小星、黄金金箔、气泡)
            const sphereItemIds = [
                "boba_pearls",
                "taro_balls",
                "peach_jelly",
                "grape_pulp",
                "grapefruit_pulp",
                "rain_drops",
                "soil_pebbles",
                "constellation_stars",
                "gold_flakes",
                "blue_bubbles"
            ];

            // 十二星座专属场景小料：直接接收容器几何参数 (containerBottom, containerTop, physics) 精准自适应定位，绝不被硬平移切掉
            const adaptiveSceneItemIds = [
                "tartan_scarf",
                "scattered_roses",
                "poker_and_watch",
                "pink_seashell_coral",
                "savanna_shadow",
                "pine_forest_shadow",
                "rose_petals_layer",
                "thorn_castle",
                "arabian_palace_tassel",
                "ice_castle_shadow",
                "lagoon_shell",
                "water_lanterns_castle"
            ];

            drinkData.inCupItems.forEach(itemId => {
                const renderer = SVG_ASSETS.inCupItems[itemId];
                if (!renderer) return;

                if (itemId === "heart_ice" || itemId === "classic_ice") {
                    // 浮力冰块类：由自身根据液面与杯底杯口自适应浮动
                    innerItems += renderer(hasLiquid, isPouring, liquidY, containerBottom, containerTop);
                } else if (itemId === "ghost_particles") {
                    // 幽灵微光：占满整杯空间，传递杯底与杯口
                    innerItems += renderer(containerBottom, containerTop);
                } else if (adaptiveSceneItemIds.includes(itemId)) {
                    // 十二星座专属杯内景观/装饰：严格按当前杯型的底/顶/宽精准构图
                    innerItems += renderer(containerBottom, containerTop, physics, glassType);
                } else if (itemId === "jellyfish" || itemId === "lemon_slice" || itemId === "orange_slice") {
                    // 悬浮在杯身中部的小料，根据杯身高度自适应居中
                    const midYDelta = (containerBottom + containerTop) / 2 - 160;
                    innerItems += `<g transform="translate(0, ${midYDelta.toFixed(1)})">${renderer()}</g>`;
                } else if (sphereItemIds.includes(itemId)) {
                    // 小球类小料：具有碰撞体积，添加多种时自动逐层向上堆叠
                    const baseDelta = containerBottom - 205;
                    const stackHeight = 18;
                    const stackOffsetY = -bottomStackIndex * stackHeight;
                    const staggerX = (bottomStackIndex % 2 === 1) ? 5 : ((bottomStackIndex > 0) ? -5 : 0);
                    const totalDeltaY = baseDelta + stackOffsetY;

                    innerItems += `<g class="in-cup-stacked-item stack-level-${bottomStackIndex}" transform="translate(${staggerX}, ${totalDeltaY.toFixed(1)})">${renderer()}</g>`;
                    bottomStackIndex++;
                } else {
                    // 独立非小球类沉底小料 (大爱心果冻、月牙软糖、沉底金沙、王妃鬼藤、珊瑚海草)：基准底对齐杯底，不参与小球堆叠
                    const baseDelta = containerBottom - 205;
                    innerItems += `<g class="in-cup-independent-item" transform="translate(0, ${baseDelta.toFixed(1)})">${renderer()}</g>`;
                }
            });
            itemsSvg = innerItems;
        }

        // 3. 杯身外框、高光与手绘笑脸 (支持 7 款杯型，包含 10000💰 奇迹圣杯)
        let cupBodySvg = "";
        let clipPathD = "";

        switch (glassType) {
            case "holy_grail":
                clipPathD = `M 34 20 L 42 125 C 55 170, 185 170, 198 125 L 206 20 Z`;
                cupBodySvg = `
                    <!-- 奇迹圣杯流金高光与神圣天使光环 -->
                    <ellipse cx="120" cy="16" rx="88" ry="12" fill="none" stroke="#fde047" stroke-width="4" opacity="0.85" stroke-dasharray="6,4"/>
                    <!-- 圣杯左右华丽手绘双耳把手 -->
                    <path d="M 38 45 C 5 45, 5 115, 42 118" stroke="#ca8a04" stroke-width="6.5" stroke-linecap="round" fill="none"/>
                    <path d="M 38 45 C 5 45, 5 115, 42 118" stroke="#222" stroke-width="2.5" stroke-linecap="round" fill="none"/>
                    <path d="M 202 45 C 235 45, 235 115, 198 118" stroke="#ca8a04" stroke-width="6.5" stroke-linecap="round" fill="none"/>
                    <path d="M 202 45 C 235 45, 235 115, 198 118" stroke="#222" stroke-width="2.5" stroke-linecap="round" fill="none"/>
                    
                    <!-- 圣杯金光浮雕高光 -->
                    <rect x="36" y="22" width="168" height="135" rx="14" fill="url(#glassReflection_${prefix})" opacity="0.4" pointer-events="none"/>
                    
                    <!-- 圣杯自信治愈笑脸 (^ v ^) -->
                    <g class="cup-smile-face" pointer-events="none">
                        <path d="M 102 100 Q 107 92 112 100" stroke="#1e1e1e" stroke-width="3.5" stroke-linecap="round" fill="none"/>
                        <path d="M 128 100 Q 133 92 138 100" stroke="#1e1e1e" stroke-width="3.5" stroke-linecap="round" fill="none"/>
                        <path d="M 109 110 Q 120 122 131 110" stroke="#1e1e1e" stroke-width="3.8" stroke-linecap="round" fill="none"/>
                        <circle cx="98" cy="107" r="4" fill="#f43f5e" opacity="0.6"/>
                        <circle cx="142" cy="107" r="4" fill="#f43f5e" opacity="0.6"/>
                    </g>

                    <!-- 圣杯金色外框与底座 -->
                    <path d="M 32 18 L 42 126 C 55 172, 185 172, 198 126 L 208 18" stroke="#222" stroke-width="5.5" stroke-linecap="round" fill="none"/>
                    <!-- 华丽高脚柱与阶梯底座 -->
                    <rect x="110" y="162" width="20" height="42" rx="4" fill="#facc15" stroke="#222" stroke-width="4.5"/>
                    <path d="M 60 210 Q 120 203 180 210 L 190 215 Q 120 208 50 215 Z" fill="#eab308" stroke="#222" stroke-width="4.5"/>
                    <!-- 闪耀星芒 -->
                    <text x="32" y="15" font-size="16" fill="#facc15">✨</text>
                    <text x="195" y="15" font-size="16" fill="#facc15">✨</text>
                `;
                break;

            case "hourglass":
                // 沙漏杯中间收腰适当调宽至 56px (从 92 到 148)，弧线优美流畅
                clipPathD = `M 24 18 L 40 80 C 60 100, 75 108, 92 110 C 75 112, 60 120, 40 140 L 24 202 A 10 10 0 0 0 34 212 L 206 212 A 10 10 0 0 0 216 202 L 200 140 C 180 120, 165 112, 148 110 C 165 108, 180 100, 200 80 L 216 18 Z`;
                cupBodySvg = `
                    <g class="cup-smile-face" pointer-events="none">
                        <circle cx="106" cy="108" r="3" fill="#1e1e1e" />
                        <circle cx="134" cy="108" r="3" fill="#1e1e1e" />
                        <path d="M 108 116 Q 120 124 132 116" stroke="#1e1e1e" stroke-width="3.2" stroke-linecap="round" fill="none" />
                    </g>
                    <path d="${clipPathD}" stroke="#222222" stroke-width="5.5" stroke-linecap="round" fill="none" />
                `;
                break;

            case "martini":
                clipPathD = `M 22 20 L 110 142 A 12 12 0 0 0 130 142 L 218 20 Z`;
                cupBodySvg = `
                    <rect x="35" y="24" width="170" height="110" fill="url(#glassReflection_${prefix})" opacity="0.4" pointer-events="none"/>
                    <!-- 倒三角杯身与笑脸 (微上移避开杯底阿格拉巴金殿穹顶) -->
                    <g class="cup-smile-face" pointer-events="none">
                        <circle cx="108" cy="60" r="3" fill="#1e1e1e" />
                        <circle cx="132" cy="60" r="3" fill="#1e1e1e" />
                        <circle cx="107.2" cy="59.2" r="0.9" fill="#ffffff" opacity="0.85"/>
                        <circle cx="131.2" cy="59.2" r="0.9" fill="#ffffff" opacity="0.85"/>
                        <path d="M 110 68 Q 120 75 130 68" stroke="#1e1e1e" stroke-width="3" stroke-linecap="round" fill="none" />
                        <circle cx="100" cy="64" r="3.2" fill="#fb7185" opacity="0.45"/>
                        <circle cx="140" cy="64" r="3.2" fill="#fb7185" opacity="0.45"/>
                    </g>
                    <!-- 倒三角杯框 -->
                    <path d="M 20 18 L 110 144 A 12 12 0 0 0 130 144 L 220 18" stroke="#222" stroke-width="5.5" stroke-linecap="round" fill="none"/>
                    <!-- 纤细高脚与底座 -->
                    <line x1="120" y1="148" x2="120" y2="204" stroke="#222" stroke-width="5.5" stroke-linecap="round"/>
                    <path d="M 65 210 Q 120 205 175 210" stroke="#222" stroke-width="5.5" stroke-linecap="round" fill="none"/>
                `;
                break;

            case "sphere":
                // 🔮 魔法水晶球杯 (几何数学级正圆水晶球体 R=70 + 84px宽阔大杯口 + 奢华复古雕花底座)
                clipPathD = `M 78 56 A 70 70 0 1 0 162 56 A 42 8 0 0 0 78 56 Z`;
                cupBodySvg = `
                    <!-- 水晶球体通透正圆反光与高光弧面 -->
                    <circle cx="120" cy="112" r="68" fill="url(#glassReflection_${prefix})" opacity="0.32" pointer-events="none"/>
                    <path d="M 74 80 A 56 56 0 0 1 114 66" stroke="#ffffff" stroke-width="5" stroke-linecap="round" fill="none" opacity="0.6" pointer-events="none"/>
                    <circle cx="68" cy="92" r="3.5" fill="#ffffff" opacity="0.7" pointer-events="none"/>
                    
                    <!-- 水晶球治愈微笑脸 (*^▽^*) (上移避开城堡尖塔，并增加星眸白高光在深色液体中清晰可见) -->
                    <g class="cup-smile-face" pointer-events="none">
                        <circle cx="106" cy="96" r="3.4" fill="#140c1c" />
                        <circle cx="134" cy="96" r="3.4" fill="#140c1c" />
                        <circle cx="105" cy="95" r="1.2" fill="#ffffff" opacity="0.9"/>
                        <circle cx="133" cy="95" r="1.2" fill="#ffffff" opacity="0.9"/>
                        <path d="M 109 104 Q 120 112 131 104" stroke="#e9d5ff" stroke-width="2.4" stroke-linecap="round" fill="none" opacity="0.85"/>
                        <path d="M 109 103.5 Q 120 111.5 131 103.5" stroke="#140c1c" stroke-width="3.2" stroke-linecap="round" fill="none" />
                        <circle cx="97" cy="100" r="3.8" fill="#f43f5e" opacity="0.55"/>
                        <circle cx="143" cy="100" r="3.8" fill="#f43f5e" opacity="0.55"/>
                    </g>
                    
                    <!-- 水晶球绝对正圆外轮廓 (R=70 正圆弧，从 78,56 顺畅包裹到底座再回到 162,56) -->
                    <path d="M 78 56 A 70 70 0 1 0 162 56" stroke="#222" stroke-width="5.5" stroke-linecap="round" fill="none"/>
                    <!-- 顶部宽阔圆润大杯唇开口 (84px通透大口，完美承托奶盖与吸管) -->
                    <ellipse cx="120" cy="56" rx="42" ry="8" fill="none" stroke="#222" stroke-width="4"/>

                    <!-- 精致雕花复古水晶球托座 (稳稳托起正圆水晶球) -->
                    <path d="M 80 174 Q 120 188 160 174 L 168 203 Q 120 213 72 203 Z" fill="#583b74" stroke="#222" stroke-width="4.5"/>
                    <ellipse cx="120" cy="204" rx="54" ry="7" fill="#754f9a" stroke="#222" stroke-width="3.8"/>
                    <path d="M 84 185 Q 120 197 156 185" stroke="#d8b4fe" stroke-width="2.5" fill="none"/>
                    <circle cx="120" cy="193" r="3.5" fill="#fde047" stroke="#222" stroke-width="1.8"/>
                `;
                break;

            case "milk_carton":
                clipPathD = `M 45 20 L 195 20 L 195 195 A 14 14 0 0 1 181 209 L 59 209 A 14 14 0 0 1 45 195 Z`;
                cupBodySvg = `
                    <rect x="48" y="24" width="144" height="180" rx="10" fill="url(#glassReflection_${prefix})" pointer-events="none"/>
                    <g class="cup-smile-face" pointer-events="none">
                        <circle cx="106" cy="120" r="3.2" fill="#1e1e1e" />
                        <circle cx="134" cy="120" r="3.2" fill="#1e1e1e" />
                        <path d="M 107 129 Q 120 138 133 129" stroke="#1e1e1e" stroke-width="3.5" stroke-linecap="round" fill="none" />
                    </g>
                    <!-- 牛奶盒方形外框 -->
                    <path d="M 45 18 L 45 196 A 14 14 0 0 0 59 210 L 181 210 A 14 14 0 0 0 195 196 L 195 18" stroke="#222" stroke-width="5.5" stroke-linecap="round" fill="none"/>
                    <!-- 侧边折角线条 -->
                    <line x1="45" y1="50" x2="195" y2="50" stroke="#222" stroke-width="2.5" stroke-dasharray="4,4" opacity="0.4"/>
                `;
                break;

            case "tulip":
                clipPathD = `M 35 18 C 50 65, 75 95, 60 145 C 50 185, 70 210, 120 210 C 170 210, 190 185, 180 145 C 165 95, 190 65, 205 18 Z`;
                cupBodySvg = `
                    <g class="cup-smile-face" pointer-events="none">
                        <circle cx="106" cy="115" r="3.2" fill="#1e1e1e" />
                        <circle cx="134" cy="115" r="3.2" fill="#1e1e1e" />
                        <path d="M 107 124 Q 120 133 133 124" stroke="#1e1e1e" stroke-width="3.5" stroke-linecap="round" fill="none" />
                    </g>
                    <path d="${clipPathD}" stroke="#222" stroke-width="5.5" stroke-linecap="round" fill="none"/>
                `;
                break;

            case "cup_medium":
                // 🥤 中杯 (精致 500ml 紧凑奶茶纸杯，比大杯更小巧更治愈)
                clipPathD = `M 54 38 L 68 192 A 12 12 0 0 0 80 204 L 160 204 A 12 12 0 0 0 172 192 L 186 38 Z`;
                cupBodySvg = `
                    <rect x="56" y="40" width="128" height="162" rx="10" fill="url(#glassReflection_${prefix})" opacity="0.35" pointer-events="none"/>
                    <!-- 中杯杯身手绘小治愈笑脸 -->
                    <g class="cup-smile-face" pointer-events="none">
                        <circle cx="108" cy="120" r="3" fill="#1e1e1e" />
                        <circle cx="132" cy="120" r="3" fill="#1e1e1e" />
                        <path d="M 109 128 Q 120 136 131 128" stroke="#1e1e1e" stroke-width="3.2" stroke-linecap="round" fill="none" />
                        <circle cx="100" cy="123" r="3" fill="#f43f5e" opacity="0.5"/>
                        <circle cx="140" cy="123" r="3" fill="#f43f5e" opacity="0.5"/>
                    </g>
                    <!-- 中杯杯身质感外框 -->
                    <path d="M 52 36 L 68 192 A 12 12 0 0 0 80 204 L 160 204 A 12 12 0 0 0 172 192 L 188 36" stroke="#222" stroke-width="5" stroke-linecap="round" fill="none"/>
                    <!-- 顶部杯沿翻边封口 -->
                    <rect x="46" y="30" width="148" height="8" rx="4" fill="#fdfbf7" stroke="#222" stroke-width="3.5"/>
                    <text x="120" y="152" font-size="8.5" font-weight="900" fill="#a8a29e" text-anchor="middle" letter-spacing="1" opacity="0.7">MEDIUM 500ML</text>
                `;
                break;

            case "cup_large":
                // 🧋 大杯 (畅饮 700ml 高挑大杯，茶饮店出单之王)
                clipPathD = `M 38 18 L 52 198 A 14 14 0 0 0 66 212 L 174 212 A 14 14 0 0 0 188 198 L 202 18 Z`;
                cupBodySvg = `
                    <rect x="40" y="20" width="160" height="190" rx="12" fill="url(#glassReflection_${prefix})" opacity="0.3" pointer-events="none"/>
                    <!-- 大杯高挑笑脸 -->
                    <g class="cup-smile-face" pointer-events="none">
                        <path d="M 102 108 Q 107 100 112 108" stroke="#1e1e1e" stroke-width="3.2" stroke-linecap="round" fill="none"/>
                        <path d="M 128 108 Q 133 100 138 108" stroke="#1e1e1e" stroke-width="3.2" stroke-linecap="round" fill="none"/>
                        <path d="M 108 120 Q 120 131 132 120" stroke="#1e1e1e" stroke-width="3.8" stroke-linecap="round" fill="none" />
                        <circle cx="97" cy="116" r="4" fill="#fb7185" opacity="0.5"/>
                        <circle cx="143" cy="116" r="4" fill="#fb7185" opacity="0.5"/>
                    </g>
                    <!-- 高挑大杯轮廓 -->
                    <path d="M 36 16 L 52 198 A 14 14 0 0 0 66 212 L 174 212 A 14 14 0 0 0 188 198 L 204 16" stroke="#222" stroke-width="5.5" stroke-linecap="round" fill="none"/>
                    <!-- 顶部封口盖 -->
                    <rect x="30" y="10" width="180" height="8" rx="4" fill="#ffffff" stroke="#222" stroke-width="3.5"/>
                    <text x="120" y="156" font-size="9" font-weight="900" fill="#a8a29e" text-anchor="middle" letter-spacing="1" opacity="0.7">LARGE 700ML</text>
                `;
                break;

            case "cup_bucket":
                // 🪣 吨吨桶 (超大 1000ml 宽口手提吨吨水果桶，畅快过瘾)
                clipPathD = `M 20 32 L 32 196 A 16 16 0 0 0 48 212 L 192 212 A 16 16 0 0 0 208 196 L 220 32 Z`;
                cupBodySvg = `
                    <!-- 宽阔大桶反光面 -->
                    <rect x="24" y="34" width="192" height="176" rx="14" fill="url(#glassReflection_${prefix})" opacity="0.35" pointer-events="none"/>
                    
                    <!-- 吨吨桶活动提手 (半圆弧形手提把手) -->
                    <path d="M 28 32 C 28 -8, 212 -8, 212 32" stroke="#f59e0b" stroke-width="8" stroke-linecap="round" fill="none"/>
                    <path d="M 28 32 C 28 -8, 212 -8, 212 32" stroke="#222" stroke-width="3" stroke-linecap="round" fill="none"/>
                    <!-- 提手连接铆钉 -->
                    <circle cx="28" cy="32" r="5" fill="#ca8a04" stroke="#222" stroke-width="2.5"/>
                    <circle cx="212" cy="32" r="5" fill="#ca8a04" stroke="#222" stroke-width="2.5"/>

                    <!-- 吨吨桶刻度尺 (300ml - 600ml - 1000ml 暴饮标志) -->
                    <g opacity="0.45" pointer-events="none">
                        <line x1="38" y1="150" x2="52" y2="150" stroke="#444" stroke-width="2.5"/>
                        <text x="56" y="153" font-size="8" font-weight="800" fill="#444">300ml</text>
                        <line x1="36" y1="110" x2="54" y2="110" stroke="#444" stroke-width="2.5"/>
                        <text x="58" y="113" font-size="8" font-weight="800" fill="#444">600ml</text>
                        <line x1="34" y1="70" x2="56" y2="70" stroke="#444" stroke-width="2.5"/>
                        <text x="60" y="73" font-size="8" font-weight="900" fill="#ea580c">1000ml 吨吨桶</text>
                    </g>

                    <!-- 憨厚开心笑脸 (≧▽≦) -->
                    <g class="cup-smile-face" pointer-events="none">
                        <path d="M 100 115 Q 106 106 112 115" stroke="#1e1e1e" stroke-width="3.5" stroke-linecap="round" fill="none"/>
                        <path d="M 128 115 Q 134 106 140 115" stroke="#1e1e1e" stroke-width="3.5" stroke-linecap="round" fill="none"/>
                        <path d="M 106 124 Q 120 140 134 124" stroke="#1e1e1e" stroke-width="4" stroke-linecap="round" fill="#f43f5e"/>
                        <circle cx="94" cy="122" r="4.5" fill="#fb7185" opacity="0.6"/>
                        <circle cx="146" cy="122" r="4.5" fill="#fb7185" opacity="0.6"/>
                    </g>

                    <!-- 宽阔桶身外框 -->
                    <path d="M 18 30 L 32 196 A 16 16 0 0 0 48 212 L 192 212 A 16 16 0 0 0 208 196 L 222 30" stroke="#222" stroke-width="5.5" stroke-linecap="round" fill="none"/>
                    <!-- 宽口桶盖边缘 -->
                    <rect x="14" y="24" width="212" height="10" rx="4" fill="#fef08a" stroke="#222" stroke-width="3.5"/>
                `;
                break;

            case "burgundy":
                // 🍷 勃艮第杯 (大肚子收口红酒高脚杯，聚拢浓郁果香，杯口精准为 62~178 宽 116px)
                clipPathD = `M 62 24 C 60 32, 24 66, 24 98 C 24 128, 76 140, 120 140 C 164 140, 216 128, 216 98 C 216 66, 180 32, 178 24 Z`;
                cupBodySvg = `
                    <path d="${clipPathD}" fill="url(#glassReflection_${prefix})" opacity="0.34" pointer-events="none"/>
                    <path d="M 60 44 C 42 66, 36 92, 46 114" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round" fill="none" opacity="0.58" pointer-events="none"/>
                    <g class="cup-smile-face" pointer-events="none">
                        <circle cx="107" cy="64" r="3.2" fill="#1e1e1e" />
                        <circle cx="133" cy="64" r="3.2" fill="#1e1e1e" />
                        <path d="M 109 72 Q 120 80 131 72" stroke="#1e1e1e" stroke-width="3.2" stroke-linecap="round" fill="none" />
                        <circle cx="98" cy="68" r="3.6" fill="#fb7185" opacity="0.45"/>
                        <circle cx="142" cy="68" r="3.6" fill="#fb7185" opacity="0.45"/>
                    </g>
                    <!-- 大肚杯身轮廓 -->
                    <path d="M 62 24 C 60 32, 24 66, 24 98 C 24 129, 76 142, 120 142 C 164 142, 216 129, 216 98 C 216 66, 180 32, 178 24" stroke="#222" stroke-width="5.2" stroke-linecap="round" fill="none"/>
                    <!-- 优雅收口杯沿 -->
                    <ellipse cx="120" cy="24" rx="58" ry="5.5" fill="none" stroke="#222" stroke-width="4"/>
                    <!-- 优雅高脚与质感底座 -->
                    <path d="M 116 142 L 117 202 L 123 202 L 124 142 Z" fill="#fef3c7" opacity="0.55" stroke="#222" stroke-width="3.2"/>
                    <path d="M 68 208 Q 120 198 172 208 Q 120 214 68 208 Z" fill="#fde68a" opacity="0.45" stroke="#222" stroke-width="4.2" stroke-linejoin="round"/>
                `;
                break;

            case "champagne":
                // 🥂 香槟杯 (高挑优雅笛型高脚杯，宽 74px 兼顾纤细仪态与杯内花瓣展示)
                clipPathD = `M 83 22 L 86 132 C 88 145, 152 145, 154 132 L 157 22 Z`;
                cupBodySvg = `
                    <path d="${clipPathD}" fill="url(#glassReflection_${prefix})" opacity="0.34" pointer-events="none"/>
                    <path d="M 92 36 L 94 126" stroke="#ffffff" stroke-width="4" stroke-linecap="round" fill="none" opacity="0.6" pointer-events="none"/>
                    <g class="cup-smile-face" pointer-events="none">
                        <circle cx="111" cy="84" r="2.8" fill="#1e1e1e" />
                        <circle cx="129" cy="84" r="2.8" fill="#1e1e1e" />
                        <path d="M 113 91 Q 120 97 127 91" stroke="#1e1e1e" stroke-width="2.8" stroke-linecap="round" fill="none" />
                        <circle cx="104" cy="88" r="3" fill="#fb7185" opacity="0.45"/>
                        <circle cx="136" cy="88" r="3" fill="#fb7185" opacity="0.45"/>
                    </g>
                    <!-- 修长笛型杯身 -->
                    <path d="M 83 22 L 86 132 C 88 147, 152 147, 154 132 L 157 22" stroke="#222" stroke-width="5" stroke-linecap="round" fill="none"/>
                    <ellipse cx="120" cy="22" rx="37" ry="4.5" fill="none" stroke="#222" stroke-width="3.6"/>
                    <!-- 优雅高脚与底座 -->
                    <line x1="120" y1="146" x2="120" y2="203" stroke="#222" stroke-width="5" stroke-linecap="round"/>
                    <path d="M 76 208 Q 120 200 164 208 Q 120 213 76 208 Z" fill="#ffe4e6" opacity="0.6" stroke="#222" stroke-width="4" stroke-linejoin="round"/>
                `;
                break;

            case "flower_tea":
                // 🍵 欧式典雅花茶杯 (修复耳柄贴合杯外壁绝不穿墙 + 温润骨瓷鎏金托碟与一体圆足)
                clipPathD = `M 32 36 C 28 76, 44 138, 84 156 Q 120 162 156 156 C 196 138, 212 76, 208 36 Z`;
                cupBodySvg = `
                    <!-- 通透玻璃质感反光面 -->
                    <path d="${clipPathD}" fill="url(#glassReflection_${prefix})" opacity="0.32" pointer-events="none"/>
                    <path d="M 46 52 C 42 86, 54 132, 82 148" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round" fill="none" opacity="0.58" pointer-events="none"/>
                    
                    <!-- 欧式优雅耳状把手 (精准从右侧杯外壁 206,52 出发并回接至右侧杯下外壁 186,126，严密贴壁不穿透杯腔) -->
                    <path d="M 206 52 C 236 48, 238 98, 212 118 C 202 125, 192 127, 185 126" stroke="#222" stroke-width="9" stroke-linecap="round" fill="none"/>
                    <path d="M 206 52 C 236 48, 238 98, 212 118 C 202 125, 192 127, 185 126" stroke="#fff8eb" stroke-width="4.2" stroke-linecap="round" fill="none"/>

                    <!-- 治愈微笑脸 -->
                    <g class="cup-smile-face" pointer-events="none">
                        <circle cx="106" cy="96" r="3.2" fill="#1e1e1e" />
                        <circle cx="134" cy="96" r="3.2" fill="#1e1e1e" />
                        <path d="M 108 105 Q 120 114 132 105" stroke="#1e1e1e" stroke-width="3.4" stroke-linecap="round" fill="none" />
                        <circle cx="98" cy="100" r="3.5" fill="#f43f5e" opacity="0.5"/>
                        <circle cx="142" cy="100" r="3.5" fill="#f43f5e" opacity="0.5"/>
                    </g>

                    <!-- 欧式骨瓷鎏金托碟 (绘制在杯足下方，严密承托杯底圆足) -->
                    <g class="cup-saucer-group">
                        <ellipse cx="120" cy="182" rx="92" ry="12" fill="#fffaf0" stroke="#222" stroke-width="4.2"/>
                        <ellipse cx="120" cy="181" rx="72" ry="7.5" fill="none" stroke="#eab308" stroke-width="2" opacity="0.75"/>
                        <path d="M 62 190 Q 120 199 178 190" stroke="#222" stroke-width="3.6" stroke-linecap="round" fill="none"/>
                    </g>

                    <!-- 杯底圆足 (稳稳坐落在托碟中央凹槽) -->
                    <path d="M 85 156 L 82 175 Q 120 182 158 175 L 155 156 Q 120 163 85 156 Z" fill="#fff8eb" stroke="#222" stroke-width="4.2" stroke-linejoin="round"/>
                    <path d="M 86 167 Q 120 173 154 167" stroke="#eab308" stroke-width="2" fill="none" opacity="0.8"/>

                    <!-- 杯身主轮廓 -->
                    <path d="M 32 36 C 28 76, 44 138, 84 156 Q 120 163 156 156 C 196 138, 212 76, 208 36" stroke="#222" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
                    <!-- 杯口优雅鎏金细沿 -->
                    <ellipse cx="120" cy="36" rx="88" ry="6" fill="none" stroke="#222" stroke-width="4.2"/>
                `;
                break;

            case "fishbowl":
                // 🐠 圆滚鱼缸杯 (巨蟹座专属：晶莹圆润大鱼缸 + 立体玻璃高光 + 稳重水蓝圈足)
                clipPathD = `M 48 48 C 22 76, 16 140, 56 172 Q 120 186 184 172 C 224 140, 218 76, 192 48 Z`;
                cupBodySvg = `
                    <!-- 鱼缸晶莹反光面与玻璃厚度 -->
                    <path d="${clipPathD}" fill="url(#glassReflection_${prefix})" opacity="0.32" pointer-events="none"/>
                    <path d="M 42 70 C 26 98, 28 142, 56 164" stroke="#ffffff" stroke-width="5" stroke-linecap="round" fill="none" opacity="0.65" pointer-events="none"/>
                    <circle cx="38" cy="116" r="3.5" fill="#ffffff" opacity="0.75" pointer-events="none"/>

                    <!-- 鱼缸治愈萌萌笑脸 (*^▽^*) -->
                    <g class="cup-smile-face" pointer-events="none">
                        <circle cx="106" cy="108" r="3.4" fill="#1e1e1e" />
                        <circle cx="134" cy="108" r="3.4" fill="#1e1e1e" />
                        <path d="M 108 117 Q 120 127 132 117" stroke="#1e1e1e" stroke-width="3.4" stroke-linecap="round" fill="none" />
                        <circle cx="97" cy="112" r="4" fill="#fb7185" opacity="0.5"/>
                        <circle cx="143" cy="112" r="4" fill="#fb7185" opacity="0.5"/>
                    </g>

                    <!-- 鱼缸平稳圆润玻璃圈足底座 -->
                    <path d="M 70 176 Q 120 187 170 176 L 175 193 Q 120 202 65 193 Z" fill="#dbeafe" stroke="#222" stroke-width="4.2" stroke-linejoin="round"/>
                    <path d="M 76 188 Q 120 195 164 188" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" fill="none" opacity="0.8"/>

                    <!-- 鱼缸圆滚滚外轮廓 -->
                    <path d="M 48 48 C 22 76, 16 140, 56 172 Q 120 186 184 172 C 224 140, 218 76, 192 48" stroke="#222" stroke-width="5.2" stroke-linecap="round" fill="none"/>
                    <!-- 顶部外翻圆润大杯唇 -->
                    <ellipse cx="120" cy="48" rx="72" ry="7" fill="none" stroke="#222" stroke-width="4.2"/>
                `;
                break;

            case "ice_goblet":
                // ❄️ 北山冰雕高脚杯 (摩羯座专属：多棱切面冰晶杯身 + 立体冰柱高脚与阶梯晶座)
                clipPathD = `M 32 26 L 40 100 C 44 138, 80 152, 120 152 C 160 152, 196 138, 200 100 L 208 26 Z`;
                cupBodySvg = `
                    <path d="${clipPathD}" fill="url(#glassReflection_${prefix})" opacity="0.34" pointer-events="none"/>
                    <!-- 冰雕杯壁棱面反光 -->
                    <path d="M 44 38 L 50 96 C 54 124, 76 140, 98 145" stroke="#ffffff" stroke-width="4.2" stroke-linecap="round" fill="none" opacity="0.72" pointer-events="none"/>
                    <path d="M 196 38 L 190 96 C 186 124, 164 140, 142 145" stroke="#e0f2fe" stroke-width="2.8" stroke-linecap="round" fill="none" opacity="0.5" pointer-events="none"/>
                    <!-- 底部冰棱刻面装饰线 -->
                    <path d="M 76 144 L 84 126 L 96 148 M 164 144 L 156 126 L 144 148" stroke="#ffffff" stroke-width="2" fill="none" opacity="0.55" pointer-events="none"/>

                    <!-- 冰晶杯身治愈微笑脸 (上移至清澈上层避开冰宫主塔尖) -->
                    <g class="cup-smile-face" pointer-events="none">
                        <circle cx="107" cy="64" r="3.2" fill="#1e1e1e" />
                        <circle cx="133" cy="64" r="3.2" fill="#1e1e1e" />
                        <path d="M 109 72 Q 120 80 131 72" stroke="#1e1e1e" stroke-width="3.2" stroke-linecap="round" fill="none" />
                        <circle cx="98" cy="68" r="3.5" fill="#38bdf8" opacity="0.5"/>
                        <circle cx="142" cy="68" r="3.5" fill="#38bdf8" opacity="0.5"/>
                    </g>

                    <!-- 冰雕多棱高脚柱与阶梯晶座 -->
                    <polygon points="108,151 132,151 126,186 114,186" fill="#bae6fd" stroke="#222" stroke-width="4" stroke-linejoin="round"/>
                    <polygon points="113,153 120,153 120,185 116,185" fill="#ffffff" opacity="0.65"/>
                    <polygon points="86,186 154,186 170,206 70,206" fill="#e0f2fe" stroke="#222" stroke-width="4.2" stroke-linejoin="round"/>
                    <polygon points="90,188 120,188 120,204 75,204" fill="#ffffff" opacity="0.55"/>
                    <line x1="82" y1="201" x2="158" y2="201" stroke="#38bdf8" stroke-width="2.2" opacity="0.7"/>

                    <!-- 杯身外框 -->
                    <path d="M 32 26 L 40 100 C 44 139, 80 153, 120 153 C 160 153, 196 139, 200 100 L 208 26" stroke="#222" stroke-width="5.2" stroke-linecap="round" fill="none"/>
                    <ellipse cx="120" cy="26" rx="88" ry="5.5" fill="none" stroke="#222" stroke-width="4"/>
                `;
                break;

            case "wave_goblet":
                // 🌊 双曲海浪杯 (水瓶座专属：双曲优雅水波杯身 + 稳重晶透浪花雕纹高脚底座)
                clipPathD = `M 36 28 C 48 68, 66 86, 54 118 C 44 146, 76 158, 120 158 C 164 158, 196 146, 186 118 C 174 86, 192 68, 204 28 Z`;
                cupBodySvg = `
                    <path d="${clipPathD}" fill="url(#glassReflection_${prefix})" opacity="0.32" pointer-events="none"/>
                    <!-- 双曲高光弧线 -->
                    <path d="M 46 44 C 55 74, 68 84, 60 114 C 54 134, 74 148, 98 152" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round" fill="none" opacity="0.65" pointer-events="none"/>
                    
                    <!-- 水波杯身治愈微笑脸 -->
                    <g class="cup-smile-face" pointer-events="none">
                        <circle cx="107" cy="94" r="3.2" fill="#1e1e1e" />
                        <circle cx="133" cy="94" r="3.2" fill="#1e1e1e" />
                        <path d="M 109 102 Q 120 110 131 102" stroke="#1e1e1e" stroke-width="3.2" stroke-linecap="round" fill="none" />
                        <circle cx="98" cy="98" r="3.5" fill="#10b981" opacity="0.45"/>
                        <circle cx="142" cy="98" r="3.5" fill="#10b981" opacity="0.45"/>
                    </g>

                    <!-- 稳重优雅的海浪浮雕高脚柱与双层海贝底座 -->
                    <path d="M 111 158 C 110 172, 114 182, 108 194 L 132 194 C 126 182, 130 172, 129 158 Z" fill="#a5f3fc" stroke="#222" stroke-width="4" stroke-linejoin="round"/>
                    <path d="M 116 164 Q 124 174 116 186" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" fill="none" opacity="0.85"/>
                    <path d="M 70 202 Q 120 188 170 202 L 166 210 Q 120 203 74 210 Z" fill="#bae6fd" stroke="#222" stroke-width="4.2" stroke-linejoin="round"/>
                    <path d="M 84 202 Q 120 195 156 202" stroke="#ffffff" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.75"/>

                    <!-- 双曲外框轮廓线条 -->
                    <path d="M 36 28 C 48 68, 66 86, 54 118 C 44 146, 76 159, 120 159 C 164 159, 196 146, 186 118 C 174 86, 192 68, 204 28" stroke="#222" stroke-width="5.2" stroke-linecap="round" fill="none"/>
                    <ellipse cx="120" cy="28" rx="84" ry="5.5" fill="none" stroke="#222" stroke-width="4"/>
                `;
                break;

            case "lantern_coupe":
                // 🏮 星灯浅碟杯 (双鱼座专属：极其优雅宽口的玛格丽特/香槟浅碟杯，配鎏金精致高脚)
                clipPathD = `M 24 40 C 22 86, 55 146, 120 146 C 185 146, 218 86, 216 40 Z`;
                cupBodySvg = `
                    <path d="${clipPathD}" fill="url(#glassReflection_${prefix})" opacity="0.32" pointer-events="none"/>
                    <!-- 浅碟弧面高光弧 -->
                    <path d="M 36 54 C 34 88, 62 134, 102 141" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round" fill="none" opacity="0.65" pointer-events="none"/>
                    
                    <!-- 浅碟杯治愈微笑脸 (优雅上移避开湖面水灯与城堡) -->
                    <g class="cup-smile-face" pointer-events="none">
                        <circle cx="107" cy="76" r="3.2" fill="#1e1e1e" />
                        <circle cx="133" cy="76" r="3.2" fill="#1e1e1e" />
                        <path d="M 109 84 Q 120 92 131 84" stroke="#1e1e1e" stroke-width="3.3" stroke-linecap="round" fill="none" />
                        <circle cx="98" cy="80" r="3.6" fill="#c084fc" opacity="0.5"/>
                        <circle cx="142" cy="80" r="3.6" fill="#c084fc" opacity="0.5"/>
                    </g>

                    <!-- 纤细鎏金高脚与装饰珠圆座 -->
                    <rect x="116" y="146" width="8" height="58" rx="3" fill="#facc15" stroke="#222" stroke-width="3.6"/>
                    <circle cx="120" cy="162" r="5.5" fill="#fde047" stroke="#222" stroke-width="3"/>
                    <path d="M 70 208 Q 120 198 170 208 L 173 213 Q 120 207 67 213 Z" fill="#facc15" stroke="#222" stroke-width="4" stroke-linejoin="round"/>

                    <!-- 浅碟外框轮廓线条 -->
                    <path d="M 24 40 C 22 86, 55 147, 120 147 C 185 147, 218 86, 216 40" stroke="#222" stroke-width="5.2" stroke-linecap="round" fill="none"/>
                    <ellipse cx="120" cy="40" rx="96" ry="6" fill="none" stroke="#222" stroke-width="4.2"/>
                `;
                break;

            case "classic":
            default:
                clipPathD = `M 22 18 L 22 195 A 15 15 0 0 0 37 210 L 203 210 A 15 15 0 0 0 218 195 L 218 18 Z`;
                cupBodySvg = `
                    <rect x="24" y="20" width="192" height="186" rx="12" fill="url(#glassReflection_${prefix})" pointer-events="none"/>
                    <path d="M 22 192 Q 120 196 218 192" stroke="#222" stroke-width="3" fill="none" opacity="0.4" pointer-events="none"/>
                    <g class="cup-smile-face" pointer-events="none">
                        <circle cx="106" cy="118" r="3.2" fill="#1e1e1e" />
                        <circle cx="134" cy="118" r="3.2" fill="#1e1e1e" />
                        <path d="M 107 127 Q 120 137 133 127" stroke="#1e1e1e" stroke-width="3.5" stroke-linecap="round" fill="none" />
                    </g>
                    <path d="M 20 16 L 20 196 A 16 16 0 0 0 36 212 L 204 212 A 16 16 0 0 0 220 196 L 220 16" stroke="#222222" stroke-width="5.5" stroke-linecap="round" fill="none" />
                `;
                break;
        }

        // 4. 顶层奶盖/积雪/白云/沙顶 (Foam) - 自适应缩放：未满时宽度最小为杯壁(严密贴壁防穿)，满杯溢出时最大为杯口*2
        let foamSvg = "";
        if (drinkData.foamLayer && drinkData.foamLayer !== "none") {
            const renderer = SVG_ASSETS.foams[drinkData.foamLayer];
            if (renderer) {
                const targetFoamBottom = hasLiquid ? liquidY : containerBottom;
                // 统一奶盖基准底为 y = 38 (落雨白云从云朵底开始算，雨丝自然垂入杯内液体)
                const foamDeltaY = targetFoamBottom - 38;

                // 各杯型开口与内腔安全宽度
                const rimWidth = physics.rimWidth || physics.width || 190;
                let foamScaleX = 1.0;

                if (isFull) {
                    // 满杯溢出时：严格围绕杯口真实宽度贴合，宽口杯微包杯沿，窄口杯柔和蓬松溢出绝不变飞碟草帽
                    const isWideRim = rimWidth >= 150;
                    const overflowWidth = isWideRim ? (rimWidth + 6) : Math.min(rimWidth * 1.12, rimWidth + 14);
                    foamScaleX = overflowWidth / 196;
                } else {
                    // 未满时：宽度最小为杯壁 (覆盖当前杯壁宽度，配合clipPath严密贴壁不穿透)
                    const progress = containerHeight > 0 ? Math.max(0, Math.min(1, (containerBottom - liquidY) / containerHeight)) : 0;
                    const bWidth = physics.bottomWidth || (physics.width * 0.7);
                    const estimatedInnerWidth = bWidth + progress * (rimWidth - bWidth);
                    const minWallWidth = Math.min(rimWidth, Math.max(estimatedInnerWidth, rimWidth * 0.85));
                    foamScaleX = minWallWidth / 196;
                }

                // 围绕中心轴 x=120 进行水平自适应缩放，垂直平移贴合液面
                const transX = 120 * (1 - foamScaleX);
                foamSvg = `<g class="cup-foam-box" transform="translate(${transX.toFixed(2)}, ${foamDeltaY.toFixed(2)}) scale(${foamScaleX.toFixed(3)}, 1)">${renderer()}</g>`;
            }
        }

        // 计算顶饰的精准垂直坐落基线 (根据有无奶盖及奶盖实际厚薄高度动态贴合，彻底告别悬空或陷入！)
        const foamTopLiftMap = {
            none: 0,
            sand_plate: -10,
            pumpkin_cream: -10,
            soil_top: -10,
            ocean_ice_cap: -11,
            cheese_foam: -11,
            night_cloud: -12,
            black_rose_cream: -12,
            snow_wood: -13,
            cotton_candy: -18,
            whipped_cream: -14,
            rain_cloud: -24,
            ice_cream_float: -22
        };
        const activeFoamId = (drinkData.foamLayer && drinkData.foamLayer !== "none") ? drinkData.foamLayer : "none";
        const foamLift = isFull ? (foamTopLiftMap[activeFoamId] || -10) : 0;
        const zodiacTopperIds = new Set([
            "blazing_bow", "rose_cloche", "bunny_and_teacups", "mermaid_tail",
            "lion_crown", "apple_flower_bow", "tiara_and_petals", "horns_and_scepter",
            "genie_lamp_moon", "ice_spire_crown", "wave_and_canoe", "rapunzel_hair_lanterns"
        ]);

        // 5. 核心立体装饰 (Toppers) - 将长杆/吸管类与前排装饰严格分层
        const topperList = Array.isArray(drinkData.toppers) && drinkData.toppers.length > 0
            ? drinkData.toppers
            : (drinkData.topper && drinkData.topper !== "none" ? [drinkData.topper] : []);

        // 后排长杆类装饰 (深入杯内，层级位于杯身和奶盖后方：玻璃吸管、爱心吸管、粉玫瑰、彩虹波板糖)
        const backTopperIds = ["glass_straw", "heart_straw", "pink_rose", "rainbow_lollipop"];
        const backTopperList = topperList.filter(t => backTopperIds.includes(t));
        const frontTopperList = topperList.filter(t => !backTopperIds.includes(t));

        // 5.1 后排长杆与吸管类图层 (深入杯内，位于杯身和奶盖后面)
        let backTopperSvg = "";
        if (backTopperList.length > 0) {
            const topperDeltaY = (containerTop - 26) - 6;
            const renderedBack = backTopperList.map(tId => {
                const renderer = SVG_ASSETS.toppers[tId];
                if (!renderer) return "";
                if (tId === "glass_straw" || tId === "heart_straw") {
                    return renderer(containerBottom, containerTop);
                } else {
                    return `<g transform="translate(0, ${topperDeltaY.toFixed(1)})">${renderer(containerBottom, containerTop)}</g>`;
                }
            }).join("");
            backTopperSvg = `<g class="cup-back-toppers-box">${renderedBack}</g>`;
        }

        // 5.2 前排装饰类图层 (严格定位在杯口/奶盖顶面，自适应各杯型杯口宽度与高度)
        let frontTopperSvg = "";
        if (frontTopperList.length > 0) {
            // 常规装饰基准杯口为 26；十二星座专属顶饰以本地 y=0 为精准坐落底边，直接锚定在 (containerTop + foamLift)
            const legacyDeltaY = (containerTop - 26) - 6;
            const seatY = containerTop + foamLift;
            const topScale = physics.topScale || 1.0;

            const offsets = [
                { x: 0, r: 0 },
                { x: -24, r: -8 },
                { x: 24, r: 8 },
                { x: -40, r: -14 },
                { x: 40, r: 14 }
            ];
            const renderedToppers = frontTopperList.map((tId, idx) => {
                const renderer = SVG_ASSETS.toppers[tId];
                if (!renderer) return "";
                const content = renderer(containerBottom, containerTop, physics, activeFoamId);
                const off = offsets[idx % offsets.length];
                if (zodiacTopperIds.has(tId)) {
                    const tx = 120 + (frontTopperList.length === 1 ? 0 : off.x);
                    const rot = frontTopperList.length === 1 ? "" : ` rotate(${off.r})`;
                    return `<g transform="translate(${tx.toFixed(1)}, ${seatY.toFixed(1)}) scale(${topScale.toFixed(3)})${rot}">${content}</g>`;
                }
                if (frontTopperList.length === 1) {
                    return `<g transform="translate(0, ${legacyDeltaY.toFixed(1)})">${content}</g>`;
                }
                return `<g transform="translate(${off.x}, ${legacyDeltaY.toFixed(1)}) rotate(${off.r} 120 ${containerTop})">${content}</g>`;
            }).join("");
            frontTopperSvg = `<g class="cup-front-toppers-box">${renderedToppers}</g>`;
        }

        return `
            <svg class="cup-svg-unified" viewBox="0 -70 240 290" width="${width}" height="${height}" style="overflow: visible;" xmlns="http://www.w3.org/2000/svg">
                <defs>
                    <linearGradient id="glassReflection_${prefix}" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.35"/>
                        <stop offset="12%" stop-color="#ffffff" stop-opacity="0.1"/>
                        <stop offset="85%" stop-color="#ffffff" stop-opacity="0"/>
                        <stop offset="100%" stop-color="#ffffff" stop-opacity="0.2"/>
                    </linearGradient>
                    ${hasLiquid ? (layers.length === 1 ? `
                        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stop-color="${layers[0].colorTop || '#84d8ff'}"/>
                            <stop offset="100%" stop-color="${layers[0].colorBottom || '#288fce'}"/>
                        </linearGradient>
                    ` : `
                        <linearGradient id="${gradId}" x1="0" y1="1" x2="0" y2="0">
                            ${(() => {
                                let stopsHtml = "";
                                const n = layers.length;
                                // 提取各层的纯正核心色调
                                const layerColors = layers.map(l => l.colorBottom || l.colorTop || '#84d8ff');

                                // 计算在已注入液体范围内的各层理论交界点百分比
                                const boundaryPcts = [];
                                let acc = 0;
                                for (let i = 0; i < n; i++) {
                                    const ratio = layers[i].ratio !== undefined ? layers[i].ratio : (1 / n);
                                    acc += ratio;
                                    boundaryPcts.push(Math.min(100, (acc / totalRatio) * 100));
                                }

                                // 根据层数智能设置相邻交界渐变带的半宽度 (例如双层各 10%，三层各 7%，四层各 5%)
                                const delta = n === 2 ? 10 : (n === 3 ? 7 : 5);

                                // 杯底起点：纯正最底层颜色
                                stopsHtml += `<stop offset="0%" stop-color="${layerColors[0]}"/>`;

                                for (let i = 0; i < n - 1; i++) {
                                    const boundary = boundaryPcts[i];
                                    const lowerStop = Math.max(0, boundary - delta);
                                    const upperStop = Math.min(100, boundary + delta);
                                    const colorCurrent = layerColors[i];
                                    const colorNext = layerColors[i + 1];

                                    // 保持当前层纯色直到过渡带下沿
                                    stopsHtml += `<stop offset="${lowerStop.toFixed(1)}%" stop-color="${colorCurrent}"/>`;
                                    // 🌟 核心交界渐变段：根据底部相邻颜色平滑晕染过渡至相邻上层颜色！
                                    stopsHtml += `<stop offset="${upperStop.toFixed(1)}%" stop-color="${colorNext}"/>`;
                                }

                                // 杯顶终点：纯正最顶层颜色直到最高液面
                                stopsHtml += `<stop offset="100%" stop-color="${layerColors[n - 1]}"/>`;

                                return stopsHtml;
                            })()}
                        </linearGradient>
                    `) : ''}
                    <clipPath id="${clipId}">
                        <path d="${clipPathD}" />
                    </clipPath>
                </defs>

                <!-- 0. 最底层：深入杯身背后的插杆类装饰与吸管 (位于杯身和奶盖后方) -->
                ${backTopperSvg}

                <!-- 1. 剪裁区：液体、杯内小料与未满时的奶盖 (液体未满时严格使用杯身剪裁，绝不穿透杯壁) -->
                <g clip-path="url(#${clipId})" class="cup-clipped-content">
                    <g class="cup-liquid-box">${liquidSvg}</g>
                    <g class="cup-items-box">${itemsSvg}</g>
                    ${!isFull ? foamSvg : ''}
                </g>

                <!-- 2. 杯身外框、厚度与笑脸 (中层，压在液体与吸管上方) -->
                <g class="cup-body-box">${cupBodySvg}</g>

                <!-- 3. 满杯奶盖 (液体已满，取消溢出剪裁，允许向上蓬松自然溢出) -->
                ${isFull ? foamSvg : ''}

                <!-- 4. 前排核心立体装饰 (最顶层，位于吸管、奶盖和杯子前方) -->
                ${frontTopperSvg}
            </svg>
        `;
    },

    // 3. 杯内小料与沉浸物 (In-Cup Ingredients)
    inCupItems: {
        // 🧊 普通方形冰块 (支持物理悬浮：无液体底部在杯底，有液体顶部与液面齐平)
        classic_ice: (hasLiquid = true, isPouring = false, liquidY = 205, containerBottom = 205, containerTop = 25) => {
            let yOffset = 0;
            if (!hasLiquid) {
                // 无液体时底部坐落在杯底 (三个冰块未平移最低处在 134)
                yOffset = (containerBottom - 2) - 134;
            } else {
                // 有液体时顶部与液面齐平 (三个冰块未平移最高处在 89)
                let targetTop = liquidY;
                // 限制不能穿透杯底
                targetTop = Math.min(targetTop, containerBottom - 45);
                // 限制最高处在杯口安全范围内
                targetTop = Math.max(targetTop, containerTop + 2);
                yOffset = targetTop - 89;
            }
            const animClass = isPouring ? "ice-floating-rise-anim" : (hasLiquid ? "ice-floating-gentle" : "ice-at-bottom");
            return `
                <g class="in-cup-item classic-ice-item" transform="translate(0, ${yOffset})">
                    <g class="${animClass}">
                        <!-- 冰块 1: 左侧微倾方块 -->
                        <g transform="translate(70, 118) rotate(-15)">
                            <rect x="-14" y="-14" width="28" height="28" rx="5" fill="#cbeeff" opacity="0.88" stroke="#222" stroke-width="2.8"/>
                            <path d="M -10 -10 L 10 -10 L 6 -4 L -10 -4 Z" fill="#ffffff" opacity="0.8"/>
                            <circle cx="2" cy="2" r="2.2" fill="#ffffff" opacity="0.85"/>
                        </g>
                        <!-- 冰块 2: 中间主方块 -->
                        <g transform="translate(125, 105) rotate(12)">
                            <rect x="-16" y="-16" width="32" height="32" rx="6" fill="#bde7ff" opacity="0.88" stroke="#222" stroke-width="3"/>
                            <path d="M -12 -12 L 12 -12 L 8 -5 L -12 -5 Z" fill="#ffffff" opacity="0.85"/>
                            <line x1="-8" y1="6" x2="6" y2="6" stroke="#ffffff" stroke-width="2" stroke-linecap="round" opacity="0.75"/>
                        </g>
                        <!-- 冰块 3: 右后侧小方块 -->
                        <g transform="translate(168, 122) rotate(-8)">
                            <rect x="-12" y="-12" width="24" height="24" rx="4" fill="#d9f3ff" opacity="0.88" stroke="#222" stroke-width="2.5"/>
                            <path d="M -8 -8 L 8 -8 L 5 -3 L -8 -3 Z" fill="#ffffff" opacity="0.8"/>
                        </g>
                    </g>
                </g>
            `;
        },
        // 💙 心形冰块 (支持物理悬浮：无液体底部在杯底，有液体顶部与液面齐平)
        heart_ice: (hasLiquid = true, isPouring = false, liquidY = 205, containerBottom = 205, containerTop = 25) => {
            let yOffset = 0;
            if (!hasLiquid) {
                // 无液体时底部坐落在杯底 (心形冰块未平移最低处在 152)
                yOffset = (containerBottom - 2) - 152;
            } else {
                // 有液体时顶部与液面齐平 (心形冰块未平移最高处在 92)
                let targetTop = liquidY;
                targetTop = Math.min(targetTop, containerBottom - 60);
                targetTop = Math.max(targetTop, containerTop + 2);
                yOffset = targetTop - 92;
            }
            const animClass = isPouring ? "ice-floating-rise-anim" : (hasLiquid ? "ice-floating-gentle" : "ice-at-bottom");
            return `
                <g class="in-cup-item heart-ice-item" transform="translate(0, ${yOffset})">
                    <g class="${animClass}">
                        <!-- 主心形冰块 (居中偏右，晶莹透亮带高光与边框) -->
                        <g transform="translate(130, 118) rotate(-10)">
                            <path d="M 0 -10 C -18 -26, -38 2, 0 34 C 38 2, 18 -26, 0 -10 Z" 
                                  fill="#b4ebff" opacity="0.92" stroke="#222" stroke-width="3" stroke-linejoin="round"/>
                            <path d="M -4 -6 C -14 -18, -26 2, 0 24 C 26 2, 14 -18, 4 -6 Z" 
                                  fill="#ffffff" opacity="0.75"/>
                            <line x1="-12" y1="-3" x2="-6" y2="10" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round"/>
                            <circle cx="8" cy="4" r="2.5" fill="#ffffff" opacity="0.85"/>
                        </g>
                        <!-- 伴生小透明心形冰块 (左侧呼应，增加层次) -->
                        <g transform="translate(80, 128) rotate(18) scale(0.68)">
                            <path d="M 0 -10 C -18 -26, -38 2, 0 34 C 38 2, 18 -26, 0 -10 Z" 
                                  fill="#d2f3ff" opacity="0.88" stroke="#222" stroke-width="3.5" stroke-linejoin="round"/>
                            <path d="M -4 -6 C -14 -18, -26 2, 0 24 C 26 2, 14 -18, 4 -6 Z" 
                                  fill="#ffffff" opacity="0.8"/>
                        </g>
                    </g>
                </g>
            `;
        },
        // 蓝色/浅色气泡 (冬之息 / 海之梦)
        blue_bubbles: () => `
            <g class="in-cup-item blue-bubbles-group">
                <circle cx="48" cy="175" r="7" fill="#ffffff" opacity="0.75" stroke="#222" stroke-width="2"/>
                <circle cx="76" cy="188" r="5" fill="#a4e4ff" opacity="0.8" stroke="#222" stroke-width="1.8"/>
                <circle cx="118" cy="180" r="9" fill="#ffffff" opacity="0.7" stroke="#222" stroke-width="2"/>
                <circle cx="140" cy="192" r="4.5" fill="#a4e4ff" opacity="0.9" stroke="#222" stroke-width="1.5"/>
                <circle cx="195" cy="178" r="6.5" fill="#ffffff" opacity="0.8" stroke="#222" stroke-width="1.8"/>
                <circle cx="50" cy="173" r="2" fill="#ffffff"/>
                <circle cx="119" cy="178" r="2.5" fill="#ffffff"/>
            </g>
        `,
        // 沉底金沙 (指间沙 - 起伏流金沙丘，带细密璀璨金砂粒子与高光星芒)
        sand_beads: () => `
            <g class="in-cup-item sand-beads-group">
                <!-- 底层深琥珀暖金沙丘 -->
                <path d="M 20 205 C 55 192, 90 200, 125 194 C 160 188, 195 196, 220 202 L 220 215 L 20 215 Z" 
                      fill="#d97706" opacity="0.65"/>
                <!-- 表层明亮璀璨流金沙丘 (带精致手绘起伏与描边) -->
                <path d="M 22 208 C 50 196, 85 204, 120 198 C 155 192, 185 200, 218 205 L 218 214 L 22 214 Z" 
                      fill="#facc15" stroke="#222" stroke-width="2.2" stroke-linejoin="round"/>
                <!-- 颗粒分明的金砂微粒 -->
                <circle cx="58" cy="201" r="3.2" fill="#ca8a04" stroke="#222" stroke-width="1.2"/>
                <circle cx="92" cy="204" r="2.8" fill="#eab308" stroke="#222" stroke-width="1.2"/>
                <circle cx="126" cy="200" r="3.5" fill="#ca8a04" stroke="#222" stroke-width="1.2"/>
                <circle cx="162" cy="203" r="3.0" fill="#eab308" stroke="#222" stroke-width="1.2"/>
                <circle cx="195" cy="206" r="2.6" fill="#ca8a04" stroke="#222" stroke-width="1.2"/>
                <!-- 闪烁金沙光斑与星芒 ✨ -->
                <circle cx="75" cy="198" r="2" fill="#ffffff" opacity="0.9"/>
                <circle cx="145" cy="196" r="2.2" fill="#ffffff" opacity="0.9"/>
                <path d="M 110 194 L 110 200 M 107 197 L 113 197" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>
                <path d="M 178 198 L 178 204 M 175 201 L 181 201" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"/>
            </g>
        `,
        // 王妃鬼藤 (翠绿带刺花藤)
        queen_vine: () => `
            <g class="in-cup-item queen-vine-group">
                <path d="M 40 188 Q 80 160, 130 145 T 195 70" 
                      stroke="#4b911c" stroke-width="6.5" stroke-linecap="round" fill="none"/>
                <path d="M 40 188 Q 80 160, 130 145 T 195 70" 
                      stroke="#222" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.4"/>
                <path d="M 85 160 C 70 140, 80 125, 95 140 C 110 155, 100 170, 85 160 Z" 
                      fill="#77c82c" stroke="#222" stroke-width="2.8"/>
                <path d="M 145 130 C 135 110, 155 95, 168 115 C 178 135, 160 145, 145 130 Z" 
                      fill="#77c82c" stroke="#222" stroke-width="2.8"/>
                <path d="M 60 140 Q 65 145 70 140 Q 65 135 60 140 Z" fill="#ffffff" opacity="0.8"/>
                <path d="M 175 160 Q 180 165 185 160 Q 180 155 175 160 Z" fill="#ffffff" opacity="0.8"/>
            </g>
        `,
        // 金色弯月软糖 (灰姑娘 - 单个大号立体晶莹蜜柚软糖，斜卧沉底，带糖晶切角高光与微霜)
        crescent_moon: () => `
            <g class="in-cup-item crescent-moon-group" transform="translate(138, 175) rotate(-14)">
                <!-- 软糖柔光外晕 -->
                <path d="M 16 -24 C 36 -6, 32 26, 2 35 C 26 22, 22 -4, -6 -18 C 0 -22, 8 -24, 16 -24 Z" 
                      fill="#fef08a" opacity="0.4" stroke-width="5" stroke="#fef08a"/>
                <!-- 月牙软糖主体 (金黄多汁Q弹) -->
                <path d="M 14 -22 C 34 -6, 30 24, 0 32 C 24 20, 20 -4, -4 -16 C 2 -20, 8 -22, 14 -22 Z" 
                      fill="#facc15" stroke="#222" stroke-width="3.2" stroke-linejoin="round"/>
                <!-- 内层柔亮透光蜜柚肉质 (立体切角渐变) -->
                <path d="M 12 -16 C 26 -3, 22 17, 4 25 C 18 15, 15 -2, -1 -11 Z" 
                      fill="#fef08a" opacity="0.9"/>
                <!-- 晶莹糖衣边缘高光弧 -->
                <path d="M 16 -18 C 28 -4, 26 14, 8 26" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" fill="none" opacity="0.9"/>
                <!-- 晶莹白砂糖粒小星点 -->
                <circle cx="18" cy="2" r="1.6" fill="#ffffff"/>
                <circle cx="10" cy="18" r="1.4" fill="#ffffff"/>
                <circle cx="6" cy="-10" r="1.5" fill="#ffffff"/>
            </g>
        `,
        // 彩雨凝珠 (耳边雨)
        rain_drops: () => `
            <g class="in-cup-item rain-drops-group">
                <path d="M 60 145 C 50 160, 70 160, 60 145 Z" fill="#ff7e94" stroke="#222" stroke-width="2.2"/>
                <path d="M 60 145 C 50 160, 70 160, 60 145 Z" fill="#ff7e94" transform="translate(0, 30) scale(1.3)"/>
                <path d="M 140 155 C 130 170, 150 170, 140 155 Z" fill="#fed65e" stroke="#222" stroke-width="2.2"/>
                <path d="M 180 140 C 172 152, 188 152, 180 140 Z" fill="#b1e35a" stroke="#222" stroke-width="2"/>
                <circle cx="100" cy="180" r="4.5" fill="#f899e6" stroke="#222" stroke-width="1.8"/>
                <circle cx="160" cy="185" r="5" fill="#fed65e" stroke="#222" stroke-width="2"/>
            </g>
        `,
        // 星座小星 (云里星)
        constellation_stars: () => `
            <g class="in-cup-item constellation-stars-group">
                <polyline points="45,170 70,185 105,175 145,190 180,165 200,180" 
                          stroke="#ffffff" stroke-width="1.8" stroke-dasharray="3,3" opacity="0.6" fill="none"/>
                <g transform="translate(45, 170)">
                    <polygon points="0,-6 2,-2 6,-2 3,1 4,5 0,3 -4,5 -3,1 -6,-2 -2,-2" fill="#ffd43f" stroke="#222" stroke-width="1.5"/>
                </g>
                <g transform="translate(70, 185)">
                    <polygon points="0,-7 2,-2 7,-2 3,1 5,6 0,3 -5,6 -3,1 -7,-2 -2,-2" fill="#ffd43f" stroke="#222" stroke-width="1.5"/>
                </g>
                <g transform="translate(145, 190)">
                    <polygon points="0,-8 3,-2 8,-2 4,2 6,7 0,4 -6,7 -4,2 -8,-2 -3,-2" fill="#ffd43f" stroke="#222" stroke-width="1.8"/>
                </g>
                <g transform="translate(180, 165)">
                    <polygon points="0,-6 2,-2 6,-2 3,1 4,5 0,3 -4,5 -3,1 -6,-2 -2,-2" fill="#ffd43f" stroke="#222" stroke-width="1.5"/>
                </g>
                <circle cx="105" cy="175" r="3.5" fill="#ffffff" opacity="0.9"/>
                <circle cx="200" cy="180" r="3" fill="#ffffff" opacity="0.9"/>
            </g>
        `,
        // 幽灵微光 (双生 - 纵向占满整杯空间，漫布双生幽蓝淡紫极光雾气与微光十字星尘)
        ghost_particles: (containerBottom = 205, containerTop = 25) => {
            const h = containerBottom - containerTop;
            const midY = (containerBottom + containerTop) / 2;
            return `
            <g class="in-cup-item ghost-particles-group">
                <!-- 占满整杯的纵向微光极光雾 (优雅半透明) -->
                <ellipse cx="95" cy="${(midY - 15).toFixed(1)}" rx="55" ry="${(h * 0.42).toFixed(1)}" fill="#c084fc" opacity="0.18"/>
                <ellipse cx="145" cy="${(midY + 10).toFixed(1)}" rx="50" ry="${(h * 0.42).toFixed(1)}" fill="#818cf8" opacity="0.2"/>
                
                <!-- 上层灵动微光气泡与星芒 -->
                <circle cx="70" cy="${(containerTop + h * 0.22).toFixed(1)}" r="5.5" fill="#e0e7ff" opacity="0.75" stroke="#222" stroke-width="1.6"/>
                <circle cx="170" cy="${(containerTop + h * 0.26).toFixed(1)}" r="6.5" fill="#ede9fe" opacity="0.75" stroke="#222" stroke-width="1.6"/>
                <path d="M 120 ${(containerTop + h * 0.18).toFixed(1)} L 120 ${(containerTop + h * 0.18 + 10).toFixed(1)} M 115 ${(containerTop + h * 0.18 + 5).toFixed(1)} L 125 ${(containerTop + h * 0.18 + 5).toFixed(1)}" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>

                <!-- 中层双色幽灵微光珠 -->
                <g class="glow-pulse-circle">
                    <circle cx="60" cy="${(containerTop + h * 0.52).toFixed(1)}" r="7" fill="#c4b5fd" stroke="#222" stroke-width="1.8"/>
                    <circle cx="58" cy="${(containerTop + h * 0.52 - 2).toFixed(1)}" r="2" fill="#ffffff"/>
                </g>
                <g class="glow-pulse-circle">
                    <circle cx="180" cy="${(containerTop + h * 0.50).toFixed(1)}" r="7" fill="#93c5fd" stroke="#222" stroke-width="1.8"/>
                    <circle cx="178" cy="${(containerTop + h * 0.50 - 2).toFixed(1)}" r="2" fill="#ffffff"/>
                </g>
                <circle cx="120" cy="${(containerTop + h * 0.46).toFixed(1)}" r="4.5" fill="#fbcfe8" opacity="0.8" stroke="#222" stroke-width="1.4"/>
                <path d="M 148 ${(containerTop + h * 0.58).toFixed(1)} L 148 ${(containerTop + h * 0.58 + 8).toFixed(1)} M 144 ${(containerTop + h * 0.58 + 4).toFixed(1)} L 152 ${(containerTop + h * 0.58 + 4).toFixed(1)}" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>

                <!-- 底层沉浸星尘与幽灵光圈 -->
                <path d="M 30 ${(containerBottom - 18).toFixed(1)} Q 120 ${(containerBottom - 26).toFixed(1)} 210 ${(containerBottom - 18).toFixed(1)} L 210 ${(containerBottom + 2).toFixed(1)} L 30 ${(containerBottom + 2).toFixed(1)} Z" fill="#818cf8" opacity="0.32"/>
                <circle cx="85" cy="${(containerBottom - 14).toFixed(1)}" r="5" fill="#ddd6fe" stroke="#222" stroke-width="1.5"/>
                <circle cx="155" cy="${(containerBottom - 12).toFixed(1)}" r="5" fill="#bfdbfe" stroke="#222" stroke-width="1.5"/>
                <circle cx="118" cy="${(containerBottom - 16).toFixed(1)}" r="3" fill="#ffffff" opacity="0.9"/>
                <path d="M 100 ${(containerBottom - 22).toFixed(1)} L 100 ${(containerBottom - 14).toFixed(1)} M 96 ${(containerBottom - 18).toFixed(1)} L 104 ${(containerBottom - 18).toFixed(1)}" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>
            </g>
            `;
        },
        // 珊瑚海草 + 底沙 (海之梦)
        coral_seaweed: () => `
            <g class="in-cup-item coral-seaweed-group">
                <path d="M 22 195 Q 120 192 218 195 L 218 212 L 22 212 Z" fill="#fae1a0" stroke="#222" stroke-width="2.5"/>
                <path d="M 50 196 L 50 170 C 42 165, 40 152, 48 150 C 52 162, 60 165, 60 172 L 60 196" 
                      fill="#ff7b63" stroke="#222" stroke-width="2.5"/>
                <path d="M 60 180 C 68 175, 72 165, 68 160 C 62 162, 58 172, 60 180" 
                      fill="#ff7b63" stroke="#222" stroke-width="2.2"/>
                <path d="M 185 196 L 185 174 C 180 168, 178 158, 185 155 C 190 164, 195 168, 195 196" 
                      fill="#ff7b63" stroke="#222" stroke-width="2.5"/>
                <path d="M 125 196 Q 115 170 130 150 T 115 130" 
                      stroke="#4ebd63" stroke-width="7" stroke-linecap="round" fill="none"/>
                <path d="M 140 196 Q 150 175 140 155" 
                      stroke="#4ebd63" stroke-width="5.5" stroke-linecap="round" fill="none"/>
                <circle cx="100" cy="165" r="4.5" fill="#ffffff" opacity="0.8" stroke="#222" stroke-width="1.8"/>
                <circle cx="148" cy="145" r="3.5" fill="#ffffff" opacity="0.8" stroke="#222" stroke-width="1.5"/>
            </g>
        `,
        // 泥土落叶与咖啡豆 (幸运盆栽)
        soil_pebbles: () => `
            <g class="in-cup-item soil-pebbles-group">
                <ellipse cx="60" cy="188" rx="8" ry="5.5" fill="#915945" stroke="#222" stroke-width="2.2" transform="rotate(-15 60 188)"/>
                <ellipse cx="110" cy="192" rx="7" ry="5" fill="#915945" stroke="#222" stroke-width="2.2"/>
                <ellipse cx="175" cy="186" rx="9" ry="6" fill="#915945" stroke="#222" stroke-width="2.2" transform="rotate(20 175 186)"/>
                <path d="M 80 175 C 65 165, 75 150, 90 165 C 98 175, 90 185, 80 175 Z" 
                      fill="#81bd43" stroke="#222" stroke-width="2.2"/>
                <path d="M 145 175 C 135 160, 150 150, 160 165 C 168 178, 155 185, 145 175 Z" 
                      fill="#81bd43" stroke="#222" stroke-width="2.2"/>
            </g>
        `,
        // 🪼 发光小水母 (新增高级小料)
        jellyfish: () => `
            <g class="in-cup-item jellyfish-group" transform="translate(110, 150)">
                <circle cx="0" cy="0" r="18" fill="#f472b6" opacity="0.25" class="glow-pulse-circle"/>
                <path d="M -16 6 C -18 -16, 18 -16, 16 6 C 10 3, 4 8, 0 4 C -4 8, -10 3, -16 6 Z" 
                      fill="#fbcfe8" stroke="#222" stroke-width="3"/>
                <circle cx="-5" cy="-2" r="1.8" fill="#222"/>
                <circle cx="5" cy="-2" r="1.8" fill="#222"/>
                <path d="M -8 8 Q -10 22 -6 28" stroke="#f472b6" stroke-width="2.2" stroke-linecap="round" fill="none"/>
                <path d="M 0 8 Q 2 24 0 30" stroke="#f472b6" stroke-width="2.2" stroke-linecap="round" fill="none"/>
                <path d="M 8 8 Q 10 22 6 28" stroke="#f472b6" stroke-width="2.2" stroke-linecap="round" fill="none"/>
            </g>
        `,
        // ✨ 黄金金箔片 (新增高级小料)
        gold_flakes: () => `
            <g class="in-cup-item gold-flakes-group">
                <polygon points="55,145 62,140 68,148 58,152" fill="#fde047" stroke="#ca8a04" stroke-width="1.5"/>
                <polygon points="110,160 120,152 125,162 112,168" fill="#fde047" stroke="#ca8a04" stroke-width="1.8"/>
                <polygon points="165,138 178,135 174,148 160,146" fill="#fde047" stroke="#ca8a04" stroke-width="1.8"/>
                <polygon points="85,180 92,175 96,182 88,185" fill="#facc15" stroke="#ca8a04" stroke-width="1.5"/>
                <polygon points="140,185 148,178 152,188 142,192" fill="#facc15" stroke="#ca8a04" stroke-width="1.5"/>
            </g>
        `,
        // 🧋 黑糖珍珠波霸 (蜜雪/一点点/茶百道/喜茶)
        boba_pearls: () => `
            <g class="in-cup-item boba-pearls-group">
                <circle cx="50" cy="188" r="9" fill="#2d1b18" stroke="#110d0c" stroke-width="2.2"/>
                <circle cx="48" cy="185" r="2.5" fill="#ffffff" opacity="0.75"/>
                <circle cx="72" cy="192" r="9.5" fill="#38211d" stroke="#110d0c" stroke-width="2.2"/>
                <circle cx="70" cy="189" r="2.8" fill="#ffffff" opacity="0.75"/>
                <circle cx="95" cy="186" r="9" fill="#251614" stroke="#110d0c" stroke-width="2.2"/>
                <circle cx="93" cy="183" r="2.2" fill="#ffffff" opacity="0.7"/>
                <circle cx="118" cy="190" r="10" fill="#321d19" stroke="#110d0c" stroke-width="2.2"/>
                <circle cx="115" cy="187" r="3" fill="#ffffff" opacity="0.8"/>
                <circle cx="142" cy="187" r="9" fill="#251614" stroke="#110d0c" stroke-width="2.2"/>
                <circle cx="140" cy="184" r="2.5" fill="#ffffff" opacity="0.75"/>
                <circle cx="165" cy="191" r="9.5" fill="#351f1b" stroke="#110d0c" stroke-width="2.2"/>
                <circle cx="162" cy="188" r="2.6" fill="#ffffff" opacity="0.75"/>
                <circle cx="188" cy="187" r="8.5" fill="#2d1b18" stroke="#110d0c" stroke-width="2.2"/>
                <circle cx="186" cy="184" r="2.2" fill="#ffffff" opacity="0.7"/>
                <circle cx="82" cy="174" r="8" fill="#3f2722" stroke="#110d0c" stroke-width="2"/>
                <circle cx="80" cy="172" r="2.2" fill="#ffffff" opacity="0.8"/>
                <circle cx="130" cy="175" r="8.5" fill="#38211d" stroke="#110d0c" stroke-width="2"/>
                <circle cx="128" cy="173" r="2.4" fill="#ffffff" opacity="0.8"/>
            </g>
        `,
        // 🍋 鲜切柠檬片 (蜜雪冰城柠檬水)
        lemon_slice: () => `
            <g class="in-cup-item lemon-slice-group" transform="translate(135, 125) rotate(22)">
                <circle cx="0" cy="0" r="26" fill="#facc15" stroke="#222" stroke-width="3.5"/>
                <circle cx="0" cy="0" r="23" fill="#ffffff" stroke="#eab308" stroke-width="1.5"/>
                <circle cx="0" cy="0" r="20" fill="#fef08a"/>
                <path d="M 0 0 L -12 -16 M 0 0 L 12 -16 M 0 0 L 20 0 M 0 0 L 12 16 M 0 0 L -12 16 M 0 0 L -20 0" 
                      stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>
                <circle cx="0" cy="0" r="3" fill="#ffffff"/>
            </g>
        `,
        // 🍊 鲜切橙片 (古茗/奈雪/茶百道)
        orange_slice: () => `
            <g class="in-cup-item orange-slice-group" transform="translate(75, 130) rotate(-18)">
                <circle cx="0" cy="0" r="28" fill="#ea580c" stroke="#222" stroke-width="3.5"/>
                <circle cx="0" cy="0" r="25" fill="#ffffff" stroke="#f97316" stroke-width="1.5"/>
                <circle cx="0" cy="0" r="22" fill="#fed7aa"/>
                <path d="M 0 0 L -14 -18 M 0 0 L 14 -18 M 0 0 L 22 0 M 0 0 L 14 18 M 0 0 L -14 18 M 0 0 L -22 0" 
                      stroke="#ffffff" stroke-width="2.8" stroke-linecap="round"/>
                <circle cx="0" cy="0" r="3.5" fill="#ffffff"/>
            </g>
        `,
        // 🍠 三色小芋圆 (茶百道芋圆奶茶)
        taro_balls: () => `
            <g class="in-cup-item taro-balls-group">
                <!-- 紫色小芋圆 -->
                <rect x="55" y="180" width="16" height="15" rx="5" fill="#c084fc" stroke="#222" stroke-width="2.2" transform="rotate(-10 63 187)"/>
                <rect x="135" y="182" width="16" height="15" rx="5" fill="#c084fc" stroke="#222" stroke-width="2.2" transform="rotate(15 143 189)"/>
                <!-- 金黄小地瓜圆 -->
                <rect x="85" y="184" width="16" height="15" rx="5" fill="#facc15" stroke="#222" stroke-width="2.2" transform="rotate(8 93 191)"/>
                <rect x="165" y="180" width="15" height="15" rx="5" fill="#facc15" stroke="#222" stroke-width="2.2" transform="rotate(-12 172 187)"/>
                <!-- 纯白小圆子 -->
                <rect x="110" y="183" width="15" height="15" rx="5" fill="#f8fafc" stroke="#222" stroke-width="2.2"/>
                <rect x="98" y="170" width="15" height="14" rx="5" fill="#e9d5ff" stroke="#222" stroke-width="2"/>
            </g>
        `,
        // 🍇 多肉葡萄果肉 (喜茶多肉葡萄)
        grape_pulp: () => `
            <g class="in-cup-item grape-pulp-group">
                <ellipse cx="65" cy="186" rx="10" ry="8" fill="#a855f7" opacity="0.88" stroke="#222" stroke-width="2.2" transform="rotate(-15 65 186)"/>
                <circle cx="63" cy="183" r="2.5" fill="#ffffff" opacity="0.75"/>
                <ellipse cx="95" cy="188" rx="11" ry="8.5" fill="#9333ea" opacity="0.88" stroke="#222" stroke-width="2.2"/>
                <ellipse cx="125" cy="185" rx="10" ry="8" fill="#7e22ce" opacity="0.88" stroke="#222" stroke-width="2.2" transform="rotate(12 125 185)"/>
                <circle cx="123" cy="182" r="2.5" fill="#ffffff" opacity="0.8"/>
                <ellipse cx="155" cy="187" rx="11" ry="8.5" fill="#a855f7" opacity="0.88" stroke="#222" stroke-width="2.2"/>
                <ellipse cx="180" cy="185" rx="9" ry="7.5" fill="#9333ea" opacity="0.88" stroke="#222" stroke-width="2" transform="rotate(-10 180 185)"/>
                <ellipse cx="110" cy="173" rx="9" ry="7.5" fill="#c084fc" opacity="0.9" stroke="#222" stroke-width="2"/>
            </g>
        `,
        // 🍑 蜜桃晶珠 (蜜雪蜜桃四季春)
        peach_jelly: () => `
            <g class="in-cup-item peach-jelly-group">
                <circle cx="60" cy="186" r="8.5" fill="#fbcfe8" opacity="0.9" stroke="#222" stroke-width="2"/>
                <circle cx="58" cy="183" r="2.2" fill="#ffffff" opacity="0.9"/>
                <circle cx="85" cy="189" r="9" fill="#f472b6" opacity="0.85" stroke="#222" stroke-width="2"/>
                <circle cx="110" cy="184" r="8.5" fill="#fda4af" opacity="0.9" stroke="#222" stroke-width="2"/>
                <circle cx="108" cy="181" r="2.2" fill="#ffffff" opacity="0.9"/>
                <circle cx="138" cy="188" r="9" fill="#fbcfe8" opacity="0.9" stroke="#222" stroke-width="2"/>
                <circle cx="165" cy="185" r="8.5" fill="#f472b6" opacity="0.85" stroke="#222" stroke-width="2"/>
                <circle cx="122" cy="173" r="7.5" fill="#fda4af" opacity="0.9" stroke="#222" stroke-width="1.8"/>
            </g>
        `,
        // 🍊 柚子粒 (杨枝甘露灵魂小料：粒粒爆汁金黄红心西柚果肉粒，晶莹透亮，带微光纤维与饱满梭形)
        grapefruit_pulp: () => `
            <g class="in-cup-item grapefruit-pulp-group">
                <!-- 红心西柚果粒梭形 1 (左) -->
                <ellipse cx="62" cy="186" rx="9.5" ry="5" fill="#f97316" opacity="0.9" stroke="#c2410c" stroke-width="1.8" transform="rotate(-25 62 186)"/>
                <ellipse cx="61" cy="184" rx="4" ry="2" fill="#fef08a" opacity="0.85" transform="rotate(-25 61 184)"/>
                
                <!-- 蜜柚金黄果粒 2 (中左) -->
                <ellipse cx="88" cy="188" rx="10" ry="5.5" fill="#fb923c" opacity="0.92" stroke="#ea580c" stroke-width="1.8" transform="rotate(15 88 188)"/>
                <circle cx="86" cy="186" r="2" fill="#ffffff" opacity="0.85"/>

                <!-- 红心西柚爆汁果肉 3 (中) -->
                <ellipse cx="118" cy="185" rx="10.5" ry="6" fill="#f87171" opacity="0.92" stroke="#dc2626" stroke-width="1.8" transform="rotate(-10 118 185)"/>
                <ellipse cx="116" cy="183" rx="5" ry="2.2" fill="#fef08a" opacity="0.85" transform="rotate(-10 116 183)"/>
                <circle cx="115" cy="182" r="1.8" fill="#ffffff" opacity="0.9"/>

                <!-- 金黄柚子粒 4 (中右) -->
                <ellipse cx="148" cy="187" rx="10" ry="5.5" fill="#fbbf24" opacity="0.9" stroke="#d97706" stroke-width="1.8" transform="rotate(20 148 187)"/>
                <ellipse cx="146" cy="185" rx="4" ry="2" fill="#ffffff" opacity="0.8" transform="rotate(20 146 185)"/>

                <!-- 红心西柚粒 5 (右) -->
                <ellipse cx="176" cy="185" rx="9" ry="5" fill="#f97316" opacity="0.9" stroke="#c2410c" stroke-width="1.8" transform="rotate(-18 176 185)"/>
                <circle cx="174" cy="183" r="1.8" fill="#ffffff" opacity="0.85"/>

                <!-- 上层叠落细嫩爆汁小果粒 -->
                <ellipse cx="102" cy="174" rx="8.5" ry="4.5" fill="#f43f5e" opacity="0.9" stroke="#be123c" stroke-width="1.6" transform="rotate(8 102 174)"/>
                <ellipse cx="134" cy="173" rx="8" ry="4.5" fill="#f59e0b" opacity="0.9" stroke="#b45309" stroke-width="1.6" transform="rotate(-12 134 173)"/>
            </g>
        `,
        // 💖 爱心果冻 (单个饱满晶莹、粉嫩Q弹的手作大爱心果冻布丁，沉底居中，带切角高光与水润光斑)
        heart_jelly: () => `
            <g class="in-cup-item heart-jelly-group" transform="translate(120, 182)">
                <!-- 果冻布丁柔和粉光外晕 -->
                <path d="M 0 -14 C -24 -36, -46 -4, 0 34 C 46 -4, 24 -36, 0 -14 Z" 
                      fill="#f472b6" opacity="0.3" stroke="#f472b6" stroke-width="5"/>
                <!-- 大爱心果冻主体 (宽约 56px，高约 48px，饱满沉底) -->
                <path d="M 0 -14 C -22 -34, -42 -2, 0 32 C 42 -2, 22 -34, 0 -14 Z" 
                      fill="#f472b6" stroke="#222" stroke-width="3.5" stroke-linejoin="round"/>
                <!-- 果冻侧切面透光质感与层次 (营造手作果冻模具倒扣立体切角) -->
                <path d="M 0 -8 C -16 -24, -32 0, 0 24 C 32 0, 16 -24, 0 -8 Z" 
                      fill="#fb7185" opacity="0.88"/>
                <!-- 果冻内部粉嫩水润半透明心芯 -->
                <path d="M 0 -4 C -10 -16, -20 0, 0 16 C 20 0, 10 -16, 0 -4 Z" 
                      fill="#fda4af" opacity="0.92"/>
                <!-- 左弧形晶亮高光弧线 (展现果冻滑润光泽) -->
                <path d="M -12 -18 C -22 -14, -28 0, -10 16" stroke="#ffffff" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.9"/>
                <!-- 右侧水润切角反光点 -->
                <circle cx="14" cy="-6" r="3.2" fill="#ffffff" opacity="0.9"/>
                <circle cx="8" cy="-14" r="2.2" fill="#ffffff" opacity="0.85"/>
                <circle cx="-2" cy="18" r="2" fill="#ffffff" opacity="0.8"/>
            </g>
        `,
        // 🐚 珍珠白贝 (巨蟹座与小美人鱼爱丽儿专属：柔美米白双层扇形贝壳，中心点缀晶莹微光大白珍珠)
        pearl_shell: () => `
            <g class="in-cup-item pearl-shell-group" transform="translate(120, 185)">
                <!-- 贝壳后背扇贝外壳 (展开的贝壳下壳) -->
                <path d="M -30 15 C -34 -8, -18 -26, 0 -24 C 18 -26, 34 -8, 30 15 C 20 22, -20 22, -30 15 Z" 
                      fill="#fef2f2" stroke="#222" stroke-width="3" stroke-linejoin="round"/>
                <!-- 贝壳内部肉粉珍珠母贝质感内衬 -->
                <path d="M -24 13 C -28 -4, -14 -18, 0 -17 C 14 -18, 28 -4, 24 13 C 15 18, -15 18, -24 13 Z" 
                      fill="#ffe4e6" opacity="0.95"/>
                <!-- 扇形贝壳放射纹路 -->
                <path d="M 0 16 L -16 -12 M 0 16 L -7 -16 M 0 16 L 0 -17 M 0 16 L 7 -16 M 0 16 L 16 -12" 
                      stroke="#f43f5e" stroke-width="1.6" opacity="0.35" stroke-linecap="round"/>
                
                <!-- 珍珠底座小阴影 -->
                <ellipse cx="0" cy="8" rx="14" ry="6" fill="#fb7185" opacity="0.4"/>

                <!-- 🌟 魔法发光大白珍珠 (R=12) -->
                <!-- 珍珠柔和外晕光环 -->
                <circle cx="0" cy="2" r="14" fill="#bae6fd" opacity="0.35"/>
                <!-- 珍珠主体 (纯白至淡蓝粉微光渐变) -->
                <circle cx="0" cy="2" r="11" fill="#ffffff" stroke="#222" stroke-width="2.5"/>
                <circle cx="0" cy="2" r="9.5" fill="#f0fdf4" opacity="0.6"/>
                <circle cx="2" cy="4" r="8" fill="#fbcfe8" opacity="0.4"/>

                <!-- 珍珠晶莹高光弧与星芒反光 -->
                <ellipse cx="-3.5" cy="-2" rx="3.5" ry="2.2" fill="#ffffff" transform="rotate(-30 -3.5 -2)"/>
                <circle cx="-3" cy="-1.5" r="1.5" fill="#ffffff"/>
                <circle cx="3" cy="5" r="1.2" fill="#ffffff" opacity="0.8"/>

                <!-- 珍珠旁的小微光星屑 -->
                <polygon points="16,-6 18,-4 16,-2 14,-4" fill="#38bdf8" opacity="0.85"/>
                <polygon points="-18,-4 -16,-2 -18,0 -20,-2" fill="#f43f5e" opacity="0.75"/>
            </g>
        `,
        // 🧣 苏格兰格子围巾飘带 (白羊座·赤火飞箭：精准挂在左侧杯口内侧自然垂落，红金格纹+精致流苏+石榴气泡)
        tartan_scarf: (containerBottom = 206, containerTop = 26, physics = {}) => {
            const leftX = 120 - ((physics.rimWidth || 190) / 2) + 22;
            const topY = containerTop + 12;
            return `
            <g class="in-cup-item tartan-scarf-group">
                <!-- 细腻石榴升腾小气泡点缀 -->
                <g opacity="0.65">
                    <circle cx="176" cy="${containerBottom - 44}" r="4.5" fill="#fff1f2" stroke="#fb7185" stroke-width="1.4"/>
                    <circle cx="188" cy="${containerBottom - 78}" r="3.2" fill="#ffffff"/>
                    <circle cx="164" cy="${containerBottom - 108}" r="5" fill="#fff1f2" stroke="#fb7185" stroke-width="1.4"/>
                    <circle cx="184" cy="${containerBottom - 134}" r="2.8" fill="#ffffff"/>
                    <circle cx="72" cy="${containerBottom - 36}" r="3.5" fill="#fff1f2"/>
                </g>
                <g transform="translate(${leftX.toFixed(1)}, ${topY.toFixed(1)})">
                    <!-- 垂挂在杯内左侧的苏格兰格子呢围巾飘带 (自然柔和S型垂摆) -->
                    <path d="M -8 2 C -14 34, -18 68, -4 104 L 16 98 C 4 66, 8 34, 14 2 Z"
                          fill="#14532d" stroke="#222" stroke-width="3" stroke-linejoin="round"/>
                    <!-- 经典苏格兰红金交叉格纹 -->
                    <path d="M -10 22 L 10 24 M -12 44 L 8 46 M -11 66 L 9 68 M -7 86 L 13 88" stroke="#ef4444" stroke-width="2.4" stroke-linecap="round"/>
                    <path d="M -10 33 L 10 35 M -11 55 L 9 57 M -9 76 L 11 78" stroke="#facc15" stroke-width="1.4" stroke-linecap="round" opacity="0.9"/>
                    <path d="M -1 4 C -6 34, -9 66, 4 100" stroke="#ef4444" stroke-width="2.2" fill="none"/>
                    <path d="M 6 4 C 2 34, -1 66, 10 98" stroke="#fde047" stroke-width="1.5" fill="none" opacity="0.9"/>
                    <!-- 围巾下摆金丝流苏 -->
                    <line x1="-2" y1="103" x2="-5" y2="115" stroke="#fde047" stroke-width="2.2" stroke-linecap="round"/>
                    <line x1="3" y1="102" x2="2" y2="115" stroke="#222" stroke-width="2.2" stroke-linecap="round"/>
                    <line x1="9" y1="100" x2="9" y2="113" stroke="#fde047" stroke-width="2.2" stroke-linecap="round"/>
                    <line x1="14" y1="98" x2="16" y2="111" stroke="#222" stroke-width="2.2" stroke-linecap="round"/>
                    <!-- 围巾顶部褶皱打结 + 凯尔特金别针 -->
                    <path d="M -14 -4 C -8 -14, 16 -14, 22 -4 C 24 6, -4 10, -14 -4 Z" fill="#166534" stroke="#222" stroke-width="3" stroke-linejoin="round"/>
                    <path d="M -8 -2 Q 4 -8 16 -2" stroke="#ef4444" stroke-width="2" fill="none"/>
                    <circle cx="5" cy="-2" r="4.2" fill="#facc15" stroke="#222" stroke-width="2"/>
                    <circle cx="4" cy="-3" r="1.2" fill="#ffffff"/>
                </g>
            </g>`;
        },
        // 🌹 散落玫瑰花瓣 (金牛座·金色圆舞：精准沉浮在花茶杯底部的立体多瓣红玫瑰、轻扬花瓣与金色微芒)
        scattered_roses: (containerBottom = 158, containerTop = 36) => {
            const baseY = containerBottom - 18;
            return `
            <g class="in-cup-item scattered-roses-group" transform="translate(120, ${baseY.toFixed(1)})">
                <!-- 左侧饱满立体红玫瑰 -->
                <g transform="translate(-36, -2) rotate(-12)">
                    <path d="M -14 2 Q -20 -6 -10 -10 Q -2 -14 4 -6" fill="#16a34a" stroke="#222" stroke-width="2"/>
                    <circle cx="0" cy="0" r="11" fill="#dc2626" stroke="#222" stroke-width="2.4"/>
                    <path d="M -6 -4 C -3 -9, 5 -9, 7 -3 C 9 3, 2 8, -4 6 C -8 4, -8 -1, -4 -3" fill="#b91c1c" stroke="#222" stroke-width="1.8"/>
                    <path d="M -3 -1 C 0 -5, 4 -2, 3 2 C 1 4, -2 3, -3 -1 Z" fill="#f87171"/>
                    <circle cx="-1" cy="-1" r="1.6" fill="#fef2f2"/>
                </g>
                <!-- 右侧舒展浮起玫瑰花瓣 -->
                <g transform="translate(36, -12) rotate(18)">
                    <path d="M -10 -4 C -4 -14, 12 -10, 12 2 C 10 10, -6 10, -10 -4 Z" fill="#ef4444" stroke="#222" stroke-width="2.2"/>
                    <path d="M -4 -3 C 0 -8, 6 -5, 6 1" stroke="#fca5a5" stroke-width="1.8" stroke-linecap="round" fill="none"/>
                </g>
                <!-- 底部中央轻落花瓣 -->
                <g transform="translate(4, 5) rotate(-8)">
                    <path d="M -12 2 C -14 -8, 2 -12, 10 -4 C 14 2, 2 10, -12 2 Z" fill="#e11d48" stroke="#222" stroke-width="2.2"/>
                    <path d="M -6 0 Q 0 -5 6 -1" stroke="#fda4af" stroke-width="1.6" stroke-linecap="round" fill="none"/>
                </g>
                <!-- 左上飘飞小花瓣 -->
                <path d="M -52 -28 C -58 -36, -46 -42, -40 -34 C -38 -28, -46 -24, -52 -28 Z" fill="#fb7185" stroke="#222" stroke-width="1.8"/>
                <!-- 舞池流金微光星芒 -->
                <path d="M 22 -28 L 24 -24 L 28 -22 L 24 -20 L 22 -16 L 20 -20 L 16 -22 L 20 -24 Z" fill="#fef08a"/>
                <circle cx="-16" cy="-18" r="2.2" fill="#fef08a" opacity="0.9"/>
                <circle cx="48" cy="-34" r="2" fill="#ffffff" opacity="0.85"/>
                <circle cx="-8" cy="-34" r="1.6" fill="#fde047" opacity="0.8"/>
            </g>`;
        },
        // 🃏 草花A牌与金怀表 (双子座·镜境茶会：完整居中安放于花茶杯腔安全区内，绝不被杯壁切掉！)
        poker_and_watch: (containerBottom = 158, containerTop = 36, physics = {}) => {
            const midY = (containerBottom + containerTop) / 2 + 12;
            const spanX = Math.min(44, ((physics.width || 160) * 0.27));
            return `
            <g class="in-cup-item poker-watch-group" transform="translate(120, ${midY.toFixed(1)})">
                <!-- 左侧：叠放的红心与草花A扑克牌 (完整展示不裁切) -->
                <g transform="translate(${(-spanX).toFixed(1)}, 2) rotate(-14)">
                    <!-- 后方微斜红心牌 -->
                    <rect x="-14" y="-22" width="28" height="40" rx="3.5" fill="#fff1f2" stroke="#222" stroke-width="2.2" transform="translate(-5, 3) rotate(-10)"/>
                    <!-- 前排草花A主牌 -->
                    <rect x="-14" y="-22" width="28" height="40" rx="3.5" fill="#ffffff" stroke="#222" stroke-width="2.6"/>
                    <text x="-10" y="-11" font-size="8.5" font-weight="900" fill="#1e1e1e" font-family="sans-serif">A</text>
                    <circle cx="0" cy="-3" r="3.4" fill="#1e1e1e"/>
                    <circle cx="-3.6" cy="2.2" r="3.4" fill="#1e1e1e"/>
                    <circle cx="3.6" cy="2.2" r="3.4" fill="#1e1e1e"/>
                    <polygon points="-1,2 1,2 2.4,8 -2.4,8" fill="#1e1e1e"/>
                    <text x="5" y="15" font-size="7.5" font-weight="900" fill="#1e1e1e" font-family="sans-serif">A</text>
                </g>
                <!-- 右侧：复古鎏金怀表 (完整展示在右侧安全区) -->
                <g transform="translate(${spanX.toFixed(1)}, 4) rotate(8)">
                    <!-- 怀表顶环与表冠 -->
                    <circle cx="0" cy="-21" r="4.5" fill="none" stroke="#ca8a04" stroke-width="2.6"/>
                    <rect x="-3" y="-18" width="6" height="4" rx="1" fill="#facc15" stroke="#222" stroke-width="1.8"/>
                    <!-- 鎏金表壳 -->
                    <circle cx="0" cy="0" r="15.5" fill="#facc15" stroke="#222" stroke-width="2.8"/>
                    <!-- 奶油白复古表盘 -->
                    <circle cx="0" cy="0" r="11.5" fill="#fefce8" stroke="#222" stroke-width="1.8"/>
                    <!-- 12/3/6/9 刻度与指针 -->
                    <line x1="0" y1="-8.5" x2="0" y2="-10.5" stroke="#222" stroke-width="1.8"/>
                    <line x1="0" y1="8.5" x2="0" y2="10.5" stroke="#222" stroke-width="1.8"/>
                    <line x1="-8.5" y1="0" x2="-10.5" y2="0" stroke="#222" stroke-width="1.8"/>
                    <line x1="8.5" y1="0" x2="10.5" y2="0" stroke="#222" stroke-width="1.8"/>
                    <line x1="0" y1="0" x2="-1" y2="-6.5" stroke="#dc2626" stroke-width="2" stroke-linecap="round"/>
                    <line x1="0" y1="0" x2="5.5" y2="2.5" stroke="#222" stroke-width="2" stroke-linecap="round"/>
                    <circle cx="0" cy="0" r="1.8" fill="#222"/>
                </g>
                <!-- 仙境漂浮小星光与红心 -->
                <path d="M 0 -22 L 2 -18 L 6 -16 L 2 -14 L 0 -10 L -2 -14 L -6 -16 L -2 -18 Z" fill="#fef08a" opacity="0.9"/>
                <circle cx="-14" cy="22" r="2" fill="#f9a8d4" opacity="0.85"/>
                <circle cx="16" cy="-18" r="2" fill="#ffffff" opacity="0.85"/>
            </g>`;
        },
        // 🪸 海星珊瑚彩贝 (巨蟹座·人鱼潮汐：精准坐落鱼缸弧底，珍珠贝壳 + 多枝鹿角珊瑚 + 立体金海星 + 气泡)
        pink_seashell_coral: (containerBottom = 182, containerTop = 48) => {
            const baseY = containerBottom - 16;
            return `
            <g class="in-cup-item pink-seashell-coral-group" transform="translate(120, ${baseY.toFixed(1)})">
                <!-- 底部柔美浅色细沙波纹 -->
                <path d="M -68 12 Q -25 2 18 8 T 68 10 L 68 20 L -68 20 Z" fill="#fef3c7" opacity="0.55"/>
                <!-- 左下粉嫩珍珠扇贝 -->
                <g transform="translate(-44, 0) rotate(-6)">
                    <path d="M -20 10 C -24 -6, -12 -20, 0 -18 C 12 -20, 24 -6, 20 10 Q 0 14 -20 10 Z" fill="#fda4af" stroke="#222" stroke-width="2.6" stroke-linejoin="round"/>
                    <path d="M 0 10 L -11 -11 M 0 10 L -4 -16 M 0 10 L 4 -16 M 0 10 L 11 -11" stroke="#e11d48" stroke-width="1.5" opacity="0.65"/>
                    <!-- 闪亮小珍珠 -->
                    <circle cx="0" cy="3" r="4.2" fill="#fffbeb" stroke="#222" stroke-width="1.6"/>
                    <circle cx="-1.3" cy="1.8" r="1.4" fill="#ffffff"/>
                </g>
                <!-- 右下优雅多分支粉红鹿角珊瑚 -->
                <g transform="translate(46, -2)">
                    <path d="M -6 14 C -8 4, -18 -2, -16 -12 C -14 -18, -7 -16, -6 -9 C -4 -2, 0 -6, 1 -16 C 2 -23, 9 -22, 8 -14 C 7 -6, 12 -8, 16 -14 C 21 -18, 25 -12, 19 -5 C 14 2, 12 8, 8 14 Z"
                          fill="#fb7185" stroke="#222" stroke-width="2.5" stroke-linejoin="round"/>
                    <path d="M -12 -10 Q -8 -4 -4 6 M 4 -15 Q 3 -4 2 8" stroke="#fecdd3" stroke-width="1.6" stroke-linecap="round" fill="none"/>
                </g>
                <!-- 底部中央立体金黄海星 -->
                <g transform="translate(2, 4) rotate(8)">
                    <polygon points="0,-11 3.4,-3.4 11,-2.6 5.2,2.8 6.8,10.5 0,6.5 -6.8,10.5 -5.2,2.8 -11,-2.6 -3.4,-3.4"
                             fill="#facc15" stroke="#222" stroke-width="2.2" stroke-linejoin="round"/>
                    <circle cx="0" cy="0" r="2.2" fill="#f59e0b"/>
                    <circle cx="0" cy="-5.5" r="1" fill="#fef9c3"/>
                    <circle cx="4.5" cy="-1.2" r="1" fill="#fef9c3"/>
                    <circle cx="-4.5" cy="-1.2" r="1" fill="#fef9c3"/>
                </g>
                <!-- 晶莹上升气泡 -->
                <circle cx="-22" cy="-26" r="4.5" fill="#ffffff" opacity="0.72" stroke="#0284c7" stroke-width="1.4"/>
                <circle cx="24" cy="-34" r="3.5" fill="#ffffff" opacity="0.8" stroke="#0284c7" stroke-width="1.2"/>
                <circle cx="-54" cy="-42" r="3" fill="#ffffff" opacity="0.75"/>
                <circle cx="58" cy="-38" r="2.6" fill="#ffffff" opacity="0.75"/>
            </g>`;
        },
        // 🦁 荣耀石剪影与金箔 (狮子座·荣耀王冠：精准坐落勃艮第杯大肚中下层，与上方笑脸清晰分离)
        savanna_shadow: (containerBottom = 140, containerTop = 24) => {
            const baseY = containerBottom - 16;
            return `
            <g class="in-cup-item savanna-shadow-group" transform="translate(120, ${baseY.toFixed(1)})">
                <!-- 远景壮丽巨大落日红日与光晕 (居于中下腹) -->
                <circle cx="-12" cy="-16" r="30" fill="#fef08a" opacity="0.52"/>
                <circle cx="-12" cy="-16" r="20" fill="#fde047" opacity="0.65"/>
                <!-- 远景非洲草原地平线与金合欢树剪影 -->
                <path d="M -82 22 L 82 22 L 82 10 Q 30 6 -20 12 T -82 10 Z" fill="#451a03" opacity="0.88"/>
                <g transform="translate(-52, 8)">
                    <path d="M 0 6 L 0 -8 C -6 -10, -16 -9, -18 -13 C -19 -17, -6 -16, 0 -15 C 4 -17, 14 -16, 17 -13 C 19 -9, 7 -10, 0 -8 Z" fill="#291509"/>
                </g>
                <!-- 荣耀石险峻悬崖 (向右伸出标志性岩峰) -->
                <path d="M -82 20 L -64 -2 L -24 -4 L 20 -20 L 22 -14 L -6 0 L -14 20 Z" fill="#291509" stroke="#1c0f07" stroke-width="2" stroke-linejoin="round"/>
                <!-- 悬崖尖端：傲立凝望的幼狮辛巴剪影 -->
                <g transform="translate(14, -27) scale(0.82)">
                    <path d="M -9 10 C -11 4, -8 -2, -2 -3 C 3 -3, 7 0, 8 6 L 10 10 L 4 10 L 3 5 L -4 6 L -5 10 Z" fill="#291509"/>
                    <path d="M -8 6 C -13 4, -15 -1, -12 -5" stroke="#291509" stroke-width="2.2" stroke-linecap="round" fill="none"/>
                    <circle cx="4" cy="-6" r="4.2" fill="#291509"/>
                    <circle cx="2" cy="-10" r="1.8" fill="#291509"/>
                    <circle cx="6.5" cy="-9.5" r="1.8" fill="#291509"/>
                </g>
                <!-- 飞舞璀璨金箔碎片 -->
                <polygon points="48,-24 53,-21 49,-16 45,-19" fill="#fef08a" opacity="0.9"/>
                <polygon points="62,-6 66,-3 62,1 58,-2" fill="#fde047" opacity="0.85"/>
                <polygon points="-38,-38 -34,-35 -37,-31 -41,-34" fill="#fef08a" opacity="0.85"/>
                <circle cx="38" cy="-34" r="2" fill="#ffffff" opacity="0.8"/>
            </g>`;
        },
        // 🌲 初雪松林剪影 (处女座·苹果初雪：精准坐底厚底玻璃杯，多层次覆雪冬松森林 + 飘雪 + 红苹果)
        pine_forest_shadow: (containerBottom = 206, containerTop = 26) => {
            const baseY = containerBottom - 16;
            return `
            <g class="in-cup-item pine-forest-shadow-group" transform="translate(120, ${baseY.toFixed(1)})">
                <!-- 远处柔和雪丘剪影 -->
                <path d="M -94 16 Q -45 -2 0 10 T 94 8 L 94 22 L -94 22 Z" fill="#7f1d1d" opacity="0.45"/>
                <!-- 远景小雪松 (增加森林纵深) -->
                <g transform="translate(-72, 2) scale(0.75)" opacity="0.85">
                    <polygon points="0,-32 10,-16 5,-16 14,-2 8,-2 17,14 -17,14 -8,-2 -14,-2 -5,-16 -10,-16" fill="#064e3b" stroke="#1e293b" stroke-width="2"/>
                </g>
                <g transform="translate(72, 0) scale(0.8)" opacity="0.85">
                    <polygon points="0,-34 10,-17 5,-17 14,-2 8,-2 17,14 -17,14 -8,-2 -14,-2 -5,-17 -10,-17" fill="#064e3b" stroke="#1e293b" stroke-width="2"/>
                </g>
                <!-- 近景左侧高大覆雪松树 -->
                <g transform="translate(-48, 0)">
                    <rect x="-3.5" y="10" width="7" height="8" fill="#451a03"/>
                    <polygon points="0,-38 11,-20 6,-20 15,-4 9,-4 19,12 -19,12 -9,-4 -15,-4 -6,-20 -11,-20" fill="#14532d" stroke="#222" stroke-width="2.3" stroke-linejoin="round"/>
                    <!-- 树梢层层积雪 -->
                    <path d="M 0 -38 L 6 -27 Q 0 -24 -6 -27 Z" fill="#ffffff"/>
                    <path d="M -10 -15 Q 0 -10 10 -15 L 8 -12 Q 0 -7 -8 -12 Z" fill="#ffffff" opacity="0.92"/>
                    <path d="M -14 2 Q 0 7 14 2 L 12 6 Q 0 10 -12 6 Z" fill="#ffffff" opacity="0.92"/>
                </g>
                <!-- 近景右侧错落覆雪松树 -->
                <g transform="translate(44, -2)">
                    <rect x="-3.5" y="12" width="7" height="8" fill="#451a03"/>
                    <polygon points="0,-42 12,-22 6,-22 17,-4 10,-4 21,14 -21,14 -10,-4 -17,-4 -6,-22 -12,-22" fill="#166534" stroke="#222" stroke-width="2.3" stroke-linejoin="round"/>
                    <path d="M 0 -42 L 7 -30 Q 0 -27 -7 -30 Z" fill="#ffffff"/>
                    <path d="M -11 -16 Q 0 -11 11 -16 L 9 -13 Q 0 -8 -9 -13 Z" fill="#ffffff" opacity="0.92"/>
                    <path d="M -15 2 Q 0 8 15 2 L 13 6 Q 0 11 -13 6 Z" fill="#ffffff" opacity="0.92"/>
                </g>
                <!-- 雪地中央红苹果 -->
                <g transform="translate(-8, 6)">
                    <path d="M -9 2 C -10 -7, -3 -10, 0 -6 C 3 -10, 10 -7, 9 2 C 8 9, -8 9, -9 2 Z" fill="#ef4444" stroke="#222" stroke-width="2.2"/>
                    <path d="M 0 -6 Q 2 -11 5 -12" stroke="#78350f" stroke-width="2" stroke-linecap="round" fill="none"/>
                    <path d="M 2 -10 C 6 -12, 9 -10, 7 -7 C 5 -6, 3 -8, 2 -10 Z" fill="#22c55e" stroke="#222" stroke-width="1.2"/>
                    <circle cx="-3.5" cy="-2" r="2" fill="#ffffff" opacity="0.85"/>
                </g>
                <!-- 林间轻飘初雪光点 -->
                <circle cx="-20" cy="-42" r="2.4" fill="#ffffff" opacity="0.85"/>
                <circle cx="18" cy="-54" r="2.8" fill="#ffffff" opacity="0.8"/>
                <circle cx="-68" cy="-58" r="2.2" fill="#ffffff" opacity="0.75"/>
                <circle cx="66" cy="-46" r="2.5" fill="#ffffff" opacity="0.85"/>
                <circle cx="6" cy="-26" r="1.8" fill="#ffffff" opacity="0.8"/>
            </g>`;
        },
        // 🌸 悬浮玫瑰花瓣 (天秤座·蔷薇晨梦：错落舒展在整个修长香槟杯中下层，告别堆叠在杯顶！)
        rose_petals_layer: (containerBottom = 146, containerTop = 22) => {
            const spanH = containerBottom - containerTop;
            const y1 = containerTop + spanH * 0.28;
            const y2 = containerTop + spanH * 0.56;
            const y3 = containerTop + spanH * 0.82;
            return `
            <g class="in-cup-item rose-petals-layer-group">
                <!-- 上层柔粉玫瑰花蕾与轻飘花瓣 -->
                <g transform="translate(106, ${y1.toFixed(1)}) rotate(-12)">
                    <circle cx="0" cy="0" r="7.5" fill="#fda4af" stroke="#222" stroke-width="2"/>
                    <path d="M -4 -2 C -2 -6, 4 -6, 5 -1 C 5 3, 1 5, -2 4 Z" fill="#f43f5e" stroke="#222" stroke-width="1.4"/>
                    <circle cx="-1" cy="-1" r="1.2" fill="#ffffff"/>
                </g>
                <path d="M 134 ${(y1 + 6).toFixed(1)} C 142 ${(y1 + 1).toFixed(1)}, 145 ${(y1 + 9).toFixed(1)}, 138 ${(y1 + 13).toFixed(1)} C 132 ${(y1 + 13).toFixed(1)}, 130 ${(y1 + 8).toFixed(1)}, 134 ${(y1 + 6).toFixed(1)} Z" fill="#ffe4e6" stroke="#222" stroke-width="1.6"/>
                <!-- 中层飘落花瓣 (避开笑脸正中，优雅分布左右) -->
                <path d="M 96 ${(y2 + 4).toFixed(1)} C 90 ${(y2 - 2).toFixed(1)}, 95 ${(y2 - 9).toFixed(1)}, 102 ${(y2 - 4).toFixed(1)} C 105 ${(y2 + 1).toFixed(1)}, 101 ${(y2 + 7).toFixed(1)}, 96 ${(y2 + 4).toFixed(1)} Z" fill="#fb7185" stroke="#222" stroke-width="1.6"/>
                <path d="M 140 ${(y2 + 10).toFixed(1)} C 147 ${(y2 + 5).toFixed(1)}, 150 ${(y2 + 13).toFixed(1)}, 143 ${(y2 + 18).toFixed(1)} C 137 ${(y2 + 18).toFixed(1)}, 136 ${(y2 + 13).toFixed(1)}, 140 ${(y2 + 10).toFixed(1)} Z" fill="#fda4af" stroke="#222" stroke-width="1.6"/>
                <!-- 底层饱满粉红玫瑰与细密上升气泡 -->
                <g transform="translate(118, ${y3.toFixed(1)}) rotate(8)">
                    <circle cx="0" cy="0" r="8.5" fill="#f43f5e" stroke="#222" stroke-width="2.1"/>
                    <path d="M -5 -3 C -3 -7, 4 -7, 5 -2 C 6 2, 2 5, -2 4 Z" fill="#fda4af" stroke="#222" stroke-width="1.4"/>
                    <circle cx="-1" cy="-1" r="1.4" fill="#ffffff"/>
                </g>
                <g transform="translate(101, ${(y3 - 4).toFixed(1)})">
                    <path d="M -5 2 C -8 -3, -2 -7, 3 -3 C 5 1, 0 5, -5 2 Z" fill="#ffe4e6" stroke="#222" stroke-width="1.5"/>
                </g>
                <circle cx="136" cy="${(y3 - 10).toFixed(1)}" r="2.6" fill="#ffffff" opacity="0.85"/>
                <circle cx="104" cy="${(y2 - 14).toFixed(1)}" r="2.2" fill="#ffffff" opacity="0.8"/>
                <circle cx="132" cy="${(y1 - 8).toFixed(1)}" r="2" fill="#ffffff" opacity="0.8"/>
            </g>`;
        },
        // 🏰 荆棘黑城堡剪影 (天蝎座·暗夜魔咒：精准坐落水晶球下弧，紫银高光哥特尖塔 + 幽绿亮窗 + 荆棘魔火，轮廓清晰绝不黑成一团！)
        thorn_castle: (containerBottom = 180, containerTop = 56) => {
            const baseY = containerBottom - 16;
            return `
            <g class="in-cup-item thorn-castle-group" transform="translate(120, ${baseY.toFixed(1)})">
                <!-- 城堡背后幽绿魔法雾气光晕 (让黑色城堡剪影极其醒目) -->
                <ellipse cx="0" cy="-14" rx="44" ry="20" fill="#22c55e" opacity="0.24"/>
                <!-- 蔓延带刺荆棘藤蔓 -->
                <path d="M -52 6 C -42 -2, -32 -16, -44 -28 M -42 -6 L -50 -10 M -37 -18 L -30 -22" stroke="#1e102e" stroke-width="3.2" stroke-linecap="round" fill="none"/>
                <path d="M 52 6 C 42 -2, 32 -16, 44 -28 M 42 -6 L 50 -10 M 37 -18 L 30 -22" stroke="#1e102e" stroke-width="3.2" stroke-linecap="round" fill="none"/>
                <!-- 哥特尖顶三塔城堡 (配紫罗兰轮廓线清晰勾勒) -->
                <polygon points="0,-48 9,-16 -9,-16" fill="#170b24" stroke="#a855f7" stroke-width="1.6" stroke-linejoin="round"/>
                <polygon points="-20,-34 -11,-10 -29,-10" fill="#170b24" stroke="#a855f7" stroke-width="1.5" stroke-linejoin="round"/>
                <polygon points="20,-34 29,-10 11,-10" fill="#170b24" stroke="#a855f7" stroke-width="1.5" stroke-linejoin="round"/>
                <!-- 城堡主体城墙与城垛 -->
                <rect x="-32" y="-12" width="64" height="28" rx="2" fill="#170b24" stroke="#a855f7" stroke-width="1.6"/>
                <rect x="-28" y="-17" width="7" height="6" fill="#170b24" stroke="#a855f7" stroke-width="1.2"/>
                <rect x="-14" y="-17" width="7" height="6" fill="#170b24" stroke="#a855f7" stroke-width="1.2"/>
                <rect x="7" y="-17" width="7" height="6" fill="#170b24" stroke="#a855f7" stroke-width="1.2"/>
                <rect x="21" y="-17" width="7" height="6" fill="#170b24" stroke="#a855f7" stroke-width="1.2"/>
                <!-- 城堡幽绿发光尖拱门与高塔魔窗 -->
                <path d="M -6 16 L -6 4 Q 0 -3 6 4 L 6 16 Z" fill="#4ade80" opacity="0.88"/>
                <rect x="-22" y="-6" width="5" height="9" rx="2.5" fill="#4ade80" opacity="0.85"/>
                <rect x="17" y="-6" width="5" height="9" rx="2.5" fill="#4ade80" opacity="0.85"/>
                <circle cx="0" cy="-26" r="2.8" fill="#86efac"/>
                <!-- 漂浮幽绿魔火微粒 -->
                <circle cx="-36" cy="-34" r="3" fill="#4ade80" opacity="0.88"/>
                <circle cx="36" cy="-34" r="3" fill="#4ade80" opacity="0.88"/>
                <circle cx="-18" cy="-46" r="2" fill="#bbf7d0" opacity="0.85"/>
                <circle cx="18" cy="-46" r="2" fill="#bbf7d0" opacity="0.85"/>
            </g>`;
        },
        // 🕌 苏丹金殿与流苏 (射手座·星野魔毯：精准适配马提尼倒三角杯腔中下层 + 阿格拉巴金殿 + 绯红金穗魔毯流苏 + 星空)
        arabian_palace_tassel: (containerBottom = 142, containerTop = 24) => {
            const baseY = containerBottom - 22;
            return `
            <g class="in-cup-item arabian-palace-tassel-group" transform="translate(120, ${baseY.toFixed(1)})">
                <!-- 星空点缀 -->
                <circle cx="-42" cy="-58" r="2" fill="#fef08a" opacity="0.9"/>
                <circle cx="46" cy="-54" r="2.2" fill="#fef08a" opacity="0.9"/>
                <path d="M -52 -42 L -50 -38 L -46 -36 L -50 -34 L -52 -30 L -54 -34 L -58 -36 L -54 -38 Z" fill="#fde047" opacity="0.9"/>
                <path d="M 52 -36 L 54 -33 L 57 -31 L 54 -29 L 52 -26 L 50 -29 L 47 -31 L 50 -33 Z" fill="#fde047" opacity="0.9"/>
                <!-- 居中苏丹黄金洋葱顶宫殿群 (贴合马提尼锥形杯底，与上方笑脸清晰分离) -->
                <g transform="translate(0, 0) scale(0.92)">
                    <!-- 两侧细长宣礼塔 -->
                    <rect x="-27" y="-22" width="5" height="26" fill="#eab308" stroke="#222" stroke-width="1.6"/>
                    <path d="M -24.5 -30 C -27 -26, -28 -24, -28 -22 L -21 -22 C -21 -24, -22 -26, -24.5 -30 Z" fill="#fde047" stroke="#222" stroke-width="1.4"/>
                    <rect x="22" y="-22" width="5" height="26" fill="#eab308" stroke="#222" stroke-width="1.6"/>
                    <path d="M 24.5 -30 C 22 -26, 21 -24, 21 -22 L 28 -22 C 28 -24, 27 -26, 24.5 -30 Z" fill="#fde047" stroke="#222" stroke-width="1.4"/>
                    <!-- 中央大洋葱头金穹顶与主殿 -->
                    <path d="M 0 -32 C -9 -22, -14 -16, -13 -6 L 13 -6 C 14 -16, 9 -22, 0 -32 Z" fill="#facc15" stroke="#222" stroke-width="2.1" stroke-linejoin="round"/>
                    <line x1="0" y1="-32" x2="0" y2="-38" stroke="#fde047" stroke-width="2" stroke-linecap="round"/>
                    <rect x="-15" y="-6" width="30" height="20" fill="#eab308" stroke="#222" stroke-width="2"/>
                    <!-- 阿拉伯尖拱门 -->
                    <path d="M -6 14 L -6 4 Q 0 -2 6 4 L 6 14 Z" fill="#1e293b"/>
                    <!-- 绯红金边魔毯与左右垂坠金流苏 (坐落在宫殿下方) -->
                    <path d="M -22 14 Q 0 19 22 14 L 18 20 Q 0 24 -18 20 Z" fill="#dc2626" stroke="#222" stroke-width="1.8"/>
                    <path d="M -16 16 Q 0 20 16 16" stroke="#fde047" stroke-width="1.4" fill="none"/>
                    <line x1="-18" y1="20" x2="-21" y2="26" stroke="#fde047" stroke-width="2" stroke-linecap="round"/>
                    <line x1="18" y1="20" x2="21" y2="26" stroke="#fde047" stroke-width="2" stroke-linecap="round"/>
                </g>
            </g>`;
        },
        // ❄️ 冰雪城堡剪影 (摩羯座·北山冰冕：精准坐底冰雕杯腔，与上方笑脸完美分层)
        ice_castle_shadow: (containerBottom = 152, containerTop = 26) => {
            const baseY = containerBottom - 12;
            return `
            <g class="in-cup-item ice-castle-shadow-group" transform="translate(120, ${baseY.toFixed(1)}) scale(0.92)">
                <!-- 背后清透冰光晕 -->
                <ellipse cx="0" cy="-16" rx="48" ry="22" fill="#ffffff" opacity="0.28"/>
                <!-- 多层次高耸冰晶城堡尖塔 -->
                <polygon points="-32,-26 -24,0 -40,0" fill="#bae6fd" stroke="#0284c7" stroke-width="1.8" stroke-linejoin="round"/>
                <polygon points="32,-26 40,0 24,0" fill="#bae6fd" stroke="#0284c7" stroke-width="1.8" stroke-linejoin="round"/>
                <polygon points="-17,-40 -8,-4 -26,-4" fill="#e0f2fe" stroke="#0284c7" stroke-width="2" stroke-linejoin="round"/>
                <polygon points="17,-40 26,-4 8,-4" fill="#e0f2fe" stroke="#0284c7" stroke-width="2" stroke-linejoin="round"/>
                <!-- 中央最高主冰塔 -->
                <polygon points="0,-54 12,-6 -12,-6" fill="#f0f9ff" stroke="#0369a1" stroke-width="2.2" stroke-linejoin="round"/>
                <polygon points="0,-51 5,-8 -2,-8" fill="#ffffff"/>
                <!-- 城堡冰晶底座城墙与阶梯拱门 -->
                <path d="M -42 -4 L 42 -4 L 38 14 Q 0 19 -38 14 Z" fill="#7dd3fc" stroke="#0369a1" stroke-width="2.2" stroke-linejoin="round"/>
                <path d="M -8 15 L -8 2 Q 0 -6 8 2 L 8 15 Z" fill="#e0f2fe" stroke="#0369a1" stroke-width="1.6"/>
                <rect x="-28" y="0" width="6" height="9" rx="3" fill="#ffffff" opacity="0.85"/>
                <rect x="22" y="0" width="6" height="9" rx="3" fill="#ffffff" opacity="0.85"/>
                <!-- 冰晶星芒闪烁 -->
                <path d="M 0 -62 L 2 -58 L 6 -56 L 2 -54 L 0 -50 L -2 -54 L -6 -56 L -2 -58 Z" fill="#ffffff"/>
                <path d="M -38 -36 L -36 -33 L -33 -31 L -36 -29 L -38 -26 L -40 -29 L -43 -31 L -40 -33 Z" fill="#ffffff" opacity="0.9"/>
                <path d="M 38 -36 L 40 -33 L 43 -31 L 40 -29 L 38 -26 L 36 -29 L 33 -31 L 36 -33 Z" fill="#ffffff" opacity="0.9"/>
            </g>`;
        },
        // 🐚 热带海礁彩贝 (水瓶座·倒悬碧海：精准贴合双曲海浪杯底，暖金螺旋海螺 + 柔美摇曳水草 + 粉珊瑚 + 气泡)
        lagoon_shell: (containerBottom = 158, containerTop = 28) => {
            const baseY = containerBottom - 16;
            return `
            <g class="in-cup-item lagoon-shell-group" transform="translate(120, ${baseY.toFixed(1)})">
                <!-- 底部浅砂海礁基线 -->
                <path d="M -58 12 Q 0 4 58 12 L 54 18 L -54 18 Z" fill="#fef08a" opacity="0.45"/>
                <!-- 左侧暖金螺旋大海螺 -->
                <g transform="translate(-34, 2) rotate(-8)">
                    <path d="M -14 8 C -17 -5, -7 -15, 5 -12 C 15 -10, 17 1, 12 8 Q 0 12 -14 8 Z" fill="#fde047" stroke="#222" stroke-width="2.4" stroke-linejoin="round"/>
                    <path d="M -7 5 C -6 -2, 2 -6, 6 -2 C 9 1, 5 6, 1 5 C -2 4, -1 0, 2 0" stroke="#b45309" stroke-width="2" stroke-linecap="round" fill="none"/>
                </g>
                <!-- 中央柔美摇曳青翠水草海带 (告别三颗圆泡泡) -->
                <g transform="translate(0, 12)">
                    <path d="M -8 2 C -14 -8, -4 -16, -9 -26 C -4 -20, 0 -10, -2 2 Z" fill="#16a34a" stroke="#222" stroke-width="2" stroke-linejoin="round"/>
                    <path d="M 0 2 C -4 -10, 8 -18, 2 -30 C 9 -22, 10 -10, 5 2 Z" fill="#22c55e" stroke="#222" stroke-width="2" stroke-linejoin="round"/>
                    <path d="M 8 2 C 12 -6, 18 -14, 13 -22 C 19 -16, 18 -6, 12 2 Z" fill="#4ade80" stroke="#222" stroke-width="1.9" stroke-linejoin="round"/>
                </g>
                <!-- 右侧热带粉珊瑚与小珍珠贝 -->
                <g transform="translate(36, 0)">
                    <path d="M -6 12 C -8 2, -14 -4, -10 -12 C -6 -16, 0 -10, 1 -4 C 4 -12, 12 -12, 11 -4 C 10 4, 11 8, 7 12 Z" fill="#fb7185" stroke="#222" stroke-width="2.3" stroke-linejoin="round"/>
                    <circle cx="-12" cy="8" r="3.5" fill="#f9a8d4" stroke="#222" stroke-width="1.6"/>
                </g>
                <!-- 晶莹气泡 -->
                <circle cx="-22" cy="-24" r="3.8" fill="#ffffff" opacity="0.78" stroke="#15803d" stroke-width="1.2"/>
                <circle cx="26" cy="-30" r="3" fill="#ffffff" opacity="0.82"/>
            </g>`;
        },
        // 🏮 水灯倒影与城堡 (双鱼座·星灯绮梦：精准坐落星灯浅碟杯腔内，完整呈现深紫科罗纳王国城堡 + 暖金倒影水灯，绝不再被切掉！)
        water_lanterns_castle: (containerBottom = 146, containerTop = 40) => {
            const baseY = containerBottom - 16;
            return `
            <g class="in-cup-item water-lanterns-castle-group" transform="translate(120, ${baseY.toFixed(1)})">
                <!-- 湖面极光暖金倒影波纹 -->
                <ellipse cx="-24" cy="6" rx="22" ry="4" fill="#fde047" opacity="0.48"/>
                <ellipse cx="6" cy="10" rx="14" ry="3" fill="#fef08a" opacity="0.4"/>
                <!-- 右侧：完整深紫科罗纳王国尖塔城堡 -->
                <g transform="translate(30, -2)">
                    <polygon points="0,-36 7,-14 -7,-14" fill="#3b0764" stroke="#c084fc" stroke-width="1.4" stroke-linejoin="round"/>
                    <polygon points="-14,-24 -8,-8 -20,-8" fill="#4c1d95" stroke="#c084fc" stroke-width="1.3" stroke-linejoin="round"/>
                    <polygon points="14,-22 20,-8 8,-8" fill="#4c1d95" stroke="#c084fc" stroke-width="1.3" stroke-linejoin="round"/>
                    <rect x="-22" y="-10" width="44" height="22" rx="2" fill="#3b0764" stroke="#c084fc" stroke-width="1.4"/>
                    <!-- 城堡暖黄小灯窗 -->
                    <rect x="-4" y="-3" width="8" height="10" rx="4" fill="#fde047" opacity="0.9"/>
                    <circle cx="-13" cy="1" r="2.2" fill="#fef08a"/>
                    <circle cx="13" cy="1" r="2.2" fill="#fef08a"/>
                </g>
                <!-- 左侧：温暖发光水中天灯 1 (大) -->
                <g transform="translate(-32, -8)">
                    <circle cx="0" cy="0" r="16" fill="#fde047" opacity="0.28"/>
                    <path d="M -8 -10 Q 0 -13 8 -10 L 6 10 Q 0 12 -6 10 Z" fill="#fbbf24" stroke="#222" stroke-width="2" stroke-linejoin="round"/>
                    <circle cx="0" cy="1" r="4.5" fill="#fef9c3"/>
                    <line x1="-6" y1="10" x2="6" y2="10" stroke="#b45309" stroke-width="1.8"/>
                </g>
                <!-- 中偏左：小天灯 2 (左移避开上方笑脸) -->
                <g transform="translate(-56, -24) scale(0.68)">
                    <circle cx="0" cy="0" r="14" fill="#fef08a" opacity="0.28"/>
                    <path d="M -8 -10 Q 0 -13 8 -10 L 6 10 Q 0 12 -6 10 Z" fill="#fde047" stroke="#222" stroke-width="2.2" stroke-linejoin="round"/>
                    <circle cx="0" cy="1" r="4.5" fill="#ffffff"/>
                </g>
                <!-- 湖面微光星点 -->
                <circle cx="-54" cy="-22" r="2" fill="#fef08a" opacity="0.85"/>
                <circle cx="4" cy="-42" r="2.2" fill="#ffffff" opacity="0.85"/>
            </g>`;
        }
    },

    // 4. 顶层封层与奶盖 (Foams & Top Layers) - 左右边缘全圆润曲线，无生硬直线
    foams: {
        none: () => ``,
        // 寒冬积雪 (原浮木积雪重构，移除木桩，重绘为纯净厚实蓬松冬雪)
        snow_wood: () => `
            <g class="foam-layer-group snow-wood-group">
                <!-- 底部蓬松淡蓝雪层阴影 -->
                <path d="M 22 28 
                         C 40 16, 70 12, 95 18 
                         C 120 12, 150 10, 175 16 
                         C 198 12, 214 20, 218 28 
                         C 226 34, 224 44, 214 46 
                         C 190 48, 160 42, 130 46 
                         C 95 42, 60 48, 26 46 
                         C 14 44, 12 34, 22 28 Z" 
                      fill="#e0f2fe" stroke="#222" stroke-width="4.5" stroke-linejoin="round"/>
                <!-- 表层多起伏厚实纯白冬雪 -->
                <path d="M 24 24 
                         C 45 10, 75 8, 100 14 
                         C 125 8, 160 8, 185 14 
                         C 205 10, 216 18, 216 24 
                         C 224 30, 222 38, 212 40 
                         C 185 42, 155 36, 125 40 
                         C 90 36, 55 42, 26 40 
                         C 16 38, 16 28, 24 24 Z" 
                      fill="#ffffff" stroke="#222" stroke-width="3.8" stroke-linejoin="round"/>
                <!-- 细微积雪凹凸弧线与冰晶雪光 -->
                <path d="M 50 24 Q 75 30 100 24" stroke="#bae6fd" stroke-width="2.2" stroke-linecap="round" fill="none"/>
                <path d="M 135 24 Q 165 30 192 24" stroke="#bae6fd" stroke-width="2.2" stroke-linecap="round" fill="none"/>
                <circle cx="82" cy="18" r="2.2" fill="#ffffff"/>
                <circle cx="152" cy="18" r="2.2" fill="#ffffff"/>
            </g>
        `,
        // 金色沙顶底盘 (指间沙)
        sand_plate: () => `
            <g class="foam-layer-group sand-plate-group">
                <!-- 左右圆润饱满沙丘弧线收边，无直线 -->
                <path d="M 26 26 
                         C 60 18, 180 18, 214 26 
                         C 224 30, 224 40, 214 44 
                         C 170 50, 70 50, 26 44 
                         C 16 40, 16 30, 26 26 Z" 
                      fill="#f3cd93" stroke="#222" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M 45 35 Q 120 42 195 35" stroke="#e0b370" stroke-width="2.5" fill="none"/>
            </g>
        `,
        // 南瓜奶油底 (灰姑娘)
        pumpkin_cream: () => `
            <g class="foam-layer-group pumpkin-cream-group">
                <!-- 左右圆润南瓜奶油泡泡收边，无直线 -->
                <path d="M 26 26 
                         Q 60 18 100 24 
                         Q 140 18 180 24 
                         Q 202 20 214 26 
                         C 225 31, 225 39, 214 44 
                         Q 120 50 26 44 
                         C 15 39, 15 31, 26 26 Z" 
                      fill="#fed458" stroke="#222" stroke-width="4.2" stroke-linejoin="round"/>
            </g>
        `,
        // 落雨白云 (耳边雨) - 雨丝不算作底部，从云朵底部(y=38)坐落算起，雨丝垂落进饮料
        rain_cloud: () => `
            <g class="foam-layer-group rain-cloud-group">
                <!-- 云朵本身：底边在 y=38 与液面严丝合缝对齐，左右圆润气泡无直线 -->
                <g class="fluffy-cloud">
                    <path d="M 42 38 
                             C 22 38, 20 18, 42 12 
                             C 38 -8, 68 -15, 84 -2 
                             C 100 -25, 140 -25, 156 -2 
                             C 172 -14, 202 -6, 198 14 
                             C 220 20, 218 38, 196 38 
                             Q 120 40 42 38 Z" 
                          fill="#ffffff" stroke="#222" stroke-width="4.8" stroke-linejoin="round"/>
                    <path d="M 75 12 Q 85 2 100 9" stroke="#222" stroke-width="2.5" fill="none" opacity="0.3"/>
                    <path d="M 140 9 Q 155 -1 170 9" stroke="#222" stroke-width="2.5" fill="none" opacity="0.3"/>
                </g>
                <!-- 彩色雨滴装饰条：从云朵底部(y=38)自然垂落深入饮料内部，不抬高云朵 -->
                <g class="cloud-rain-drops">
                    <line x1="68" y1="36" x2="68" y2="58" stroke="#ff7e94" stroke-width="2.6" stroke-linecap="round"/>
                    <line x1="102" y1="38" x2="102" y2="68" stroke="#b0dc56" stroke-width="2.6" stroke-linecap="round"/>
                    <line x1="138" y1="36" x2="138" y2="62" stroke="#f69fe3" stroke-width="2.6" stroke-linecap="round"/>
                    <line x1="172" y1="38" x2="172" y2="66" stroke="#fed43f" stroke-width="2.6" stroke-linecap="round"/>
                </g>
            </g>
        `,
        // 夜幕星云 (射手座·星野魔毯：丝绒深蓝云卷 + 点点碎金星芒)
        night_cloud: () => `
            <g class="foam-layer-group night-cloud-group">
                <path d="M 24 28 
                         C 40 12, 70 8, 94 18 
                         C 114 4, 152 4, 172 17 
                         C 192 10, 210 18, 216 26 
                         C 225 31, 224 41, 214 45 
                         C 168 50, 72 50, 26 45 
                         C 16 41, 15 31, 24 28 Z" 
                      fill="#1e3a78" stroke="#222" stroke-width="4.4" stroke-linejoin="round"/>
                <path d="M 46 28 Q 76 20 106 26 M 136 25 Q 168 18 196 27" stroke="#60a5fa" stroke-width="2.2" stroke-linecap="round" fill="none" opacity="0.55"/>
                <circle cx="56" cy="36" r="2.2" fill="#fde047"/>
                <circle cx="120" cy="34" r="2" fill="#fef08a"/>
                <circle cx="182" cy="35" r="2.2" fill="#fde047"/>
                <circle cx="88" cy="24" r="1.5" fill="#ffffff" opacity="0.85"/>
                <circle cx="154" cy="22" r="1.5" fill="#ffffff" opacity="0.85"/>
            </g>
        `,
        // 黑色玄武岩玫瑰膏 (天蝎座·暗夜魔咒：丝绒暗紫黑玫瑰膏 + 柔紫浮雕卷纹)
        black_rose_cream: () => `
            <g class="foam-layer-group black-rose-cream-group">
                <path d="M 24 28 
                         C 40 15, 65 10, 86 19 
                         C 102 8, 134 8, 150 18 
                         C 170 9, 198 13, 216 26 
                         C 225 31, 224 41, 214 45 
                         C 162 50, 78 50, 26 45 
                         C 16 41, 15 31, 24 28 Z" 
                      fill="#23192e" stroke="#181020" stroke-width="4.4" stroke-linejoin="round"/>
                <path d="M 48 25 C 66 15, 86 28, 78 35" stroke="#7e22ce" stroke-width="2.6" stroke-linecap="round" fill="none" opacity="0.75"/>
                <path d="M 106 20 C 124 10, 144 24, 136 33" stroke="#9333ea" stroke-width="2.6" stroke-linecap="round" fill="none" opacity="0.75"/>
                <path d="M 164 23 C 184 14, 200 26, 192 34" stroke="#7e22ce" stroke-width="2.6" stroke-linecap="round" fill="none" opacity="0.75"/>
            </g>
        `,
        // 浮冰奶盖 (海之梦 - 嵌入清爽晶莹蓝色碎冰颗粒与冰晶折射)
        ocean_ice_cap: () => `
            <g class="foam-layer-group ocean-ice-cap-group">
                <!-- 浮冰厚奶盖底托 (微带冰川浅海淡蓝渐变透光) -->
                <path d="M 24 26 
                         C 45 12, 85 10, 115 20 
                         C 145 10, 185 10, 216 24 
                         C 226 29, 226 39, 216 44 
                         C 170 50, 70 50, 24 44 
                         C 14 39, 14 29, 24 26 Z" 
                      fill="#f0f9ff" stroke="#222" stroke-width="4.5" stroke-linejoin="round"/>
                
                <!-- 嵌入其中的晶莹多棱角蓝色碎冰 (半透明冰川蓝与深浅折射) -->
                <!-- 碎冰块 1 (左侧立体积冰) -->
                <polygon points="46,24 58,16 66,26 54,34" fill="#7dd3fc" stroke="#0284c7" stroke-width="1.8" opacity="0.9"/>
                <polygon points="46,24 58,16 54,22 44,28" fill="#bae6fd" opacity="0.85"/>
                
                <!-- 碎冰块 2 (左中晶莹碎冰) -->
                <polygon points="76,26 88,18 96,28 84,36" fill="#38bdf8" stroke="#0284c7" stroke-width="1.8" opacity="0.92"/>
                <polygon points="76,26 88,18 84,24 74,30" fill="#ffffff" opacity="0.8"/>

                <!-- 碎冰块 3 (中央大冰晶) -->
                <polygon points="110,20 126,12 136,24 120,32" fill="#7dd3fc" stroke="#0284c7" stroke-width="2" opacity="0.95"/>
                <polygon points="110,20 126,12 122,18 108,24" fill="#ffffff" opacity="0.9"/>
                <line x1="122" y1="18" x2="120" y2="32" stroke="#0284c7" stroke-width="1.5" opacity="0.8"/>

                <!-- 碎冰块 4 (右中菱形碎冰) -->
                <polygon points="146,24 158,16 168,26 156,34" fill="#38bdf8" stroke="#0284c7" stroke-width="1.8" opacity="0.9"/>
                <polygon points="146,24 158,16 154,22 144,28" fill="#e0f2fe" opacity="0.85"/>

                <!-- 碎冰块 5 (右侧小碎冰晶) -->
                <polygon points="178,26 190,20 196,28 186,34" fill="#7dd3fc" stroke="#0284c7" stroke-width="1.8" opacity="0.88"/>
                <polygon points="178,26 190,20 186,24 176,30" fill="#ffffff" opacity="0.75"/>

                <!-- 散落细碎冰晶微粒与闪耀折射星芒 -->
                <circle cx="70" cy="32" r="2.2" fill="#38bdf8" opacity="0.85"/>
                <circle cx="102" cy="30" r="2.8" fill="#bae6fd" opacity="0.9"/>
                <circle cx="140" cy="32" r="2.5" fill="#38bdf8" opacity="0.85"/>
                <circle cx="172" cy="32" r="2" fill="#7dd3fc" opacity="0.8"/>
                <path d="M 125 15 L 127 19 L 131 20 L 127 21 L 125 25 L 123 21 L 119 20 L 123 19 Z" fill="#ffffff" opacity="0.95"/>
            </g>
        `,
        // 巧克力花泥 (幸运盆栽)
        soil_top: () => `
            <g class="foam-layer-group soil-top-group">
                <!-- 左右圆润泥土小丘弧线，无直线 -->
                <path d="M 24 26 
                         Q 65 18 120 18 
                         Q 175 18 216 24 
                         C 226 29, 226 39, 216 44 
                         Q 120 52 24 44 
                         C 14 39, 14 29, 24 26 Z" 
                      fill="#693c2a" stroke="#222" stroke-width="4.5" stroke-linejoin="round"/>
            </g>
        `,
        // 🍬 梦幻棉花糖顶 (重构为一体成型云朵轮廓，粉紫蓝三色柔和晕染，彻底告别三个生硬椭圆拼接)
        cotton_candy: () => `
            <g class="foam-layer-group cotton-candy-group">
                <!-- 粉紫蓝柔滑内底色团 -->
                <path d="M 28 38 C 18 32, 20 14, 38 12 C 44 -4, 74 -8, 88 4 C 102 -12, 138 -12, 152 4 C 166 -8, 196 -4, 202 12 C 220 14, 222 32, 212 38 C 194 46, 46 46, 28 38 Z"
                      fill="#f5d0fe"/>
                <path d="M 28 38 C 18 32, 20 14, 38 12 C 44 -4, 74 -8, 88 4 L 96 42 C 62 44, 36 42, 28 38 Z"
                      fill="#fbcfe8" opacity="0.9"/>
                <path d="M 152 4 C 166 -8, 196 -4, 202 12 C 220 14, 222 32, 212 38 C 200 42, 170 44, 144 42 Z"
                      fill="#bae6fd" opacity="0.85"/>
                <!-- 统一温润手绘云朵黑外框 -->
                <path d="M 28 38 C 18 32, 20 14, 38 12 C 44 -4, 74 -8, 88 4 C 102 -12, 138 -12, 152 4 C 166 -8, 196 -4, 202 12 C 220 14, 222 32, 212 38 C 194 46, 46 46, 28 38 Z"
                      fill="none" stroke="#222" stroke-width="4.2" stroke-linejoin="round"/>
                <!-- 棉花糖蓬松高光弧线与彩糖粒 -->
                <path d="M 52 14 Q 68 6 82 14" stroke="#ffffff" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.8"/>
                <path d="M 106 8 Q 120 1 134 8" stroke="#ffffff" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.8"/>
                <path d="M 160 14 Q 174 6 188 14" stroke="#ffffff" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.8"/>
                <circle cx="64" cy="28" r="2.2" fill="#f472b6"/>
                <circle cx="122" cy="26" r="2.2" fill="#a855f7"/>
                <circle cx="176" cy="28" r="2.2" fill="#38bdf8"/>
            </g>
        `,
        // 🧀 芝士厚奶盖 (喜茶/茶百道/古茗)
        cheese_foam: () => `
            <g class="foam-layer-group cheese-foam-group">
                <!-- 左右两端完全采用饱满柔滑的奶油圆弧收边，无任何生硬直线 -->
                <path d="M 24 28 
                         C 45 18, 75 14, 105 20 
                         C 135 14, 175 14, 216 26 
                         C 226 31, 226 41, 216 46 
                         C 180 54, 140 48, 100 52 
                         C 60 48, 40 54, 24 46 
                         C 14 41, 14 31, 24 28 Z" 
                      fill="#fef9c3" stroke="#222" stroke-width="4.2" stroke-linejoin="round"/>
                <path d="M 38 25 C 68 21, 100 23, 130 21" stroke="#fef08a" stroke-width="3" stroke-linecap="round" fill="none"/>
            </g>
        `,
        // 🍦 鲜奶油雪顶 (茶颜悦色幽兰拿铁 / 星巴克星冰乐)
        whipped_cream: () => `
            <g class="foam-layer-group whipped-cream-group">
                <!-- 底层绵密大奶油波浪 (两端圆润翻卷，绝无直线平切，基准底稳坐液面) -->
                <path d="M 26 42 
                         C 18 36, 22 26, 36 28 
                         C 50 20, 80 20, 94 34 
                         C 112 18, 148 18, 168 34 
                         C 182 22, 210 26, 216 36 
                         C 222 42, 214 48, 204 46 
                         C 170 48, 70 48, 36 46 
                         C 26 46, 24 44, 26 42 Z" 
                      fill="#ffffff" stroke="#222" stroke-width="4.2" stroke-linejoin="round"/>
                <!-- 中层向内螺旋堆叠 -->
                <path d="M 48 35 C 55 12, 105 8, 120 25 C 135 10, 175 12, 185 35 Z" 
                      fill="#fffbeb" stroke="#222" stroke-width="4" stroke-linejoin="round"/>
                <!-- 顶峰优雅尖角旋转雪顶 -->
                <path d="M 80 22 C 90 -5, 130 -12, 140 5 C 145 15, 125 22, 115 22 Z" 
                      fill="#ffffff" stroke="#222" stroke-width="3.8" stroke-linejoin="round"/>
                <path d="M 125 -6 Q 135 -14 130 -2" stroke="#222" stroke-width="2.5" stroke-linecap="round" fill="none"/>
                <!-- 奶白色高光条纹 -->
                <path d="M 65 28 Q 85 18 105 24" stroke="#fef08a" stroke-width="2.5" stroke-linecap="round" fill="none" opacity="0.6"/>
                <path d="M 135 24 Q 155 18 175 28" stroke="#fef08a" stroke-width="2.5" stroke-linecap="round" fill="none" opacity="0.6"/>
            </g>
        `,
        // 🍨 香草冰淇淋浮顶 (一点点冰淇淋红茶)
        ice_cream_float: () => `
            <g class="foam-layer-group ice-cream-float-group" transform="translate(120, 15)">
                <ellipse cx="0" cy="5" rx="34" ry="24" fill="#fef3c7" stroke="#222" stroke-width="4.5"/>
                <circle cx="-10" cy="-6" r="3" fill="#ffffff" opacity="0.8"/>
                <circle cx="12" cy="0" r="2.5" fill="#ffffff" opacity="0.8"/>
                <path d="M -24 12 Q -12 18 0 12 Q 12 18 24 12" stroke="#222" stroke-width="3.5" fill="none" stroke-linecap="round"/>
            </g>
        `
    },

    // 5. 核心立体顶饰 (Toppers)
    toppers: {
        none: () => ``,
        // 👑 黄金皇冠猫咪 (新增高级顶饰)
        crown_cat: () => `
            <g class="topper-group crown-cat-topper" transform="translate(120, -22)">
                <!-- 纯白猫猫头 -->
                <ellipse cx="0" cy="24" rx="28" ry="22" fill="#ffffff" stroke="#222" stroke-width="4.2"/>
                <!-- 猫耳朵 -->
                <polygon points="-22,10 -15,-10 -5,6" fill="#ffffff" stroke="#222" stroke-width="3.5" stroke-linejoin="round"/>
                <polygon points="-19,8 -15,-4 -8,6" fill="#f472b6"/>
                <polygon points="22,10 15,-10 5,6" fill="#ffffff" stroke="#222" stroke-width="3.5" stroke-linejoin="round"/>
                <polygon points="19,8 15,-4 8,6" fill="#f472b6"/>
                <!-- 黄金小皇冠 -->
                <polygon points="-12,-6 -14,-22 -5,-14 0,-24 5,-14 14,-22 12,-6" fill="#facc15" stroke="#222" stroke-width="3" stroke-linejoin="round"/>
                <circle cx="0" cy="-24" r="2.5" fill="#f43f5e"/>
                <!-- 眯眼笑脸与红晕 -->
                <path d="M -12 22 Q -8 18 -4 22" stroke="#222" stroke-width="3" stroke-linecap="round" fill="none"/>
                <path d="M 4 22 Q 8 18 12 22" stroke="#222" stroke-width="3" stroke-linecap="round" fill="none"/>
                <polygon points="-2,27 2,27 0,29" fill="#f472b6"/>
                <ellipse cx="-16" cy="26" rx="4" ry="2.5" fill="#ffb4c8" opacity="0.8"/>
                <ellipse cx="16" cy="26" rx="4" ry="2.5" fill="#ffb4c8" opacity="0.8"/>
            </g>
        `,
        // 戴红围巾小雪人 (冬之息)
        snowman: () => `
            <g class="topper-group snowman-topper" transform="translate(145, -35)">
                <rect x="-32" y="10" width="12" height="50" rx="4" fill="#3c5268" stroke="#222" stroke-width="3.5" transform="rotate(-18)"/>
                <ellipse cx="12" cy="40" rx="19" ry="17" fill="#ffffff" stroke="#222" stroke-width="4"/>
                <circle cx="12" cy="18" r="14" fill="#ffffff" stroke="#222" stroke-width="4"/>
                <path d="M 0 26 Q 12 30 25 26 Q 16 35 0 26 Z" fill="#e84141" stroke="#222" stroke-width="2.5"/>
                <path d="M 3 27 L -10 32 L -6 44 L 4 34 Z" fill="#e84141" stroke="#222" stroke-width="2.5"/>
                <circle cx="17" cy="15" r="2" fill="#222"/>
                <circle cx="23" cy="16" r="1.5" fill="#222"/>
                <polygon points="21,18 31,19 21,21" fill="#ff7824" stroke="#222" stroke-width="1.8"/>
            </g>
        `,
        // 沙雕城堡 (指间沙)
        sand_castle: () => `
            <g class="topper-group sand-castle-topper" transform="translate(75, -55)">
                <path d="M 10 70 L 10 38 L 22 38 L 22 45 L 32 45 L 32 38 L 45 38 L 45 45 L 55 45 L 55 38 L 78 38 L 78 70 Z" 
                      fill="#e9bf7c" stroke="#222" stroke-width="4" stroke-linejoin="round"/>
                <path d="M 30 40 L 30 18 L 36 18 L 36 12 L 45 2 L 54 12 L 54 18 L 60 18 L 60 40 Z" 
                      fill="#e0b26b" stroke="#222" stroke-width="3.8" stroke-linejoin="round"/>
                <path d="M 38 70 L 38 52 A 6 6 0 0 1 52 52 L 52 70 Z" fill="#b98941" stroke="#222" stroke-width="2.8"/>
                <polygon points="12,38 18,22 24,38" fill="#d9a85c" stroke="#222" stroke-width="2.8"/>
                <polygon points="64,38 70,22 76,38" fill="#d9a85c" stroke="#222" stroke-width="2.8"/>
            </g>
        `,
        // 🌹 盛放粉玫瑰 (精致法式手绘层叠重瓣粉玫瑰，花茎显著加长深入杯内，图层位于杯身和奶盖后方)
        pink_rose: () => `
            <g class="topper-group pink-rose-topper" transform="translate(130, -35) rotate(12)">
                <!-- 1. 加长优雅绿枝花茎 (深入杯内深处) 与双生嫩叶 -->
                <path d="M 0 32 Q -8 80 -18 135" stroke="#222" stroke-width="8" stroke-linecap="round" fill="none"/>
                <path d="M 0 32 Q -8 80 -18 135" stroke="#2d6a12" stroke-width="5.5" stroke-linecap="round" fill="none"/>
                <path d="M -1 32 Q -9 80 -19 135" stroke="#4ade80" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.6"/>
                <!-- 左嫩叶 (带清晰叶脉与嫩绿高光) -->
                <path d="M -4 34 C -22 36 -28 22 -14 18 C -6 20 -2 28 -4 34 Z" fill="#4ade80" stroke="#222" stroke-width="2.6" stroke-linejoin="round"/>
                <path d="M -4 34 Q -12 28 -18 20" stroke="#166534" stroke-width="1.8" fill="none" stroke-linecap="round"/>
                <!-- 右嫩叶 -->
                <path d="M 2 38 C 18 42 26 28 14 22 C 6 24 2 32 2 38 Z" fill="#34d399" stroke="#222" stroke-width="2.6" stroke-linejoin="round"/>
                <path d="M 2 38 Q 10 32 18 24" stroke="#065f46" stroke-width="1.8" fill="none" stroke-linecap="round"/>
                <!-- 花托花萼 -->
                <polygon points="-8,28 0,36 8,28 4,24 -4,24" fill="#22c55e" stroke="#222" stroke-width="2.4"/>

                <!-- 2. 外层舒展大花瓣 (柔和外翻，层次分明，暗粉衬托) -->
                <!-- 底层花瓣阴影底衬 -->
                <path d="M -26 20 C -38 0 -22 -24 0 -24 C 22 -24 38 0 26 20 C 12 30 -12 30 -26 20 Z" 
                      fill="#e11d48" stroke="#222" stroke-width="4.5" stroke-linejoin="round"/>
                <!-- 左下外瓣 -->
                <path d="M -24 16 C -34 2 -26 -16 -10 -16 C -4 -4 -6 16 -24 16 Z" 
                      fill="#f472b6" stroke="#222" stroke-width="3" stroke-linejoin="round"/>
                <!-- 右下外瓣 -->
                <path d="M 24 16 C 34 2 26 -16 10 -16 C 4 -4 6 16 24 16 Z" 
                      fill="#f472b6" stroke="#222" stroke-width="3" stroke-linejoin="round"/>
                <!-- 顶后外瓣 -->
                <path d="M -16 -14 C -12 -26 12 -26 16 -14 C 8 -8 -8 -8 -16 -14 Z" 
                      fill="#fb7185" stroke="#222" stroke-width="3" stroke-linejoin="round"/>
                <!-- 正面下托大花瓣 (优雅内凹卷曲弧度) -->
                <path d="M -20 18 C -10 28 10 28 20 18 C 15 8 -15 8 -20 18 Z" 
                      fill="#f472b6" stroke="#222" stroke-width="3.2" stroke-linejoin="round"/>
                <path d="M -14 20 Q 0 24 14 20" stroke="#fdf2f8" stroke-width="2.2" stroke-linecap="round" fill="none"/>

                <!-- 3. 中层抱合旋转花瓣 -->
                <path d="M -16 8 C -22 -6 -8 -16 0 -12 C 10 -16 22 -4 16 8 C 8 16 -8 16 -16 8 Z" 
                      fill="#ec4899" stroke="#222" stroke-width="3.2" stroke-linejoin="round"/>
                <path d="M -14 2 C -12 -10 2 -12 8 -6" stroke="#fbcfe8" stroke-width="2.2" stroke-linecap="round" fill="none"/>
                <path d="M 12 4 C 10 -8 -2 -10 -6 -4" stroke="#fbcfe8" stroke-width="2" stroke-linecap="round" fill="none"/>

                <!-- 4. 核心初绽螺旋花芯 (优雅水滴卷心) -->
                <path d="M -8 -2 C -10 -10 0 -14 6 -8 C 10 -2 4 6 -2 6 C -6 6 -8 2 -8 -2 Z" 
                      fill="#be185d" stroke="#222" stroke-width="2.5" stroke-linejoin="round"/>
                <path d="M -4 -4 C -2 -8 4 -6 3 -2 C 2 2 -2 2 -4 -1" stroke="#fdf2f8" stroke-width="2" stroke-linecap="round" fill="none"/>

                <!-- 5. 花瓣边缘晨露小水滴 -->
                <circle cx="16" cy="12" r="2.2" fill="#ffffff" opacity="0.85"/>
                <circle cx="-16" cy="6" r="1.8" fill="#ffffff" opacity="0.85"/>
            </g>
        `,
        // 南瓜与繁花 (灰姑娘)
        pumpkin_flowers: () => `
            <g class="topper-group pumpkin-flowers-topper" transform="translate(45, -35)">
                <g class="pumpkin-left">
                    <path d="M 38 10 C 35 2, 42 -4, 40 -10" stroke="#3d7221" stroke-width="4.5" stroke-linecap="round" fill="none"/>
                    <ellipse cx="18" cy="20" rx="14" ry="22" fill="#f8921e" stroke="#222" stroke-width="4"/>
                    <ellipse cx="58" cy="20" rx="14" ry="22" fill="#f8921e" stroke="#222" stroke-width="4"/>
                    <ellipse cx="38" cy="22" rx="18" ry="24" fill="#ffa733" stroke="#222" stroke-width="4"/>
                </g>
                <g class="flowers-right" transform="translate(68, 5)">
                    <circle cx="15" cy="0" r="10" fill="#a4dcfa" stroke="#222" stroke-width="2.8"/>
                    <circle cx="15" cy="0" r="3" fill="#ffffff"/>
                    <circle cx="34" cy="8" r="9" fill="#ffaec4" stroke="#222" stroke-width="2.8"/>
                    <circle cx="34" cy="8" r="2.8" fill="#ffffff"/>
                    <circle cx="20" cy="22" r="11" fill="#c9b5f5" stroke="#222" stroke-width="2.8"/>
                    <circle cx="20" cy="22" r="3.2" fill="#ffffff"/>
                    <circle cx="42" cy="25" r="8.5" fill="#fee066" stroke="#222" stroke-width="2.8"/>
                    <circle cx="42" cy="25" r="2.5" fill="#ffffff"/>
                </g>
            </g>
        `,
        // 发光八角大黄星 (云里星)
        glowing_big_star: () => `
            <g class="topper-group glowing-star-topper" transform="translate(120, -18)">
                <circle cx="0" cy="0" r="32" fill="#fed646" opacity="0.3" class="glow-pulse-circle"/>
                <path d="M 0 -28 
                         C 4 -12, 12 -4, 28 0 
                         C 12 4, 4 12, 0 28 
                         C -4 12, -12 4, -28 0 
                         C -12 -4, -4 -12, 0 -28 Z" 
                      fill="#ffe259" stroke="#222" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M 0 -18 
                         C 2 -8, 8 -2, 18 0 
                         C 8 2, 2 8, 0 18 
                         C -2 8, -8 2, -18 0 
                         C -8 -2, -2 -8, 0 -18 Z" 
                      fill="#ffffff" opacity="0.75"/>
            </g>
        `,
        // 双生小幽灵 (双生)
        twin_ghosts: () => `
            <g class="topper-group twin-ghosts-topper" transform="translate(75, -28)">
                <g class="blue-ghost" transform="translate(0, 0)">
                    <circle cx="0" cy="0" r="16" fill="#8ec5fc" opacity="0.3" class="glow-pulse-circle"/>
                    <path d="M -12 6 C -14 -12, 14 -12, 12 6 C 8 4, 4 8, 0 5 C -4 8, -8 4, -12 6 Z" 
                          fill="#d8ecff" stroke="#222" stroke-width="3.2"/>
                    <circle cx="-3" cy="-1" r="1.5" fill="#222"/>
                    <circle cx="4" cy="-1" r="1.5" fill="#222"/>
                    <ellipse cx="-5" cy="2" rx="1.5" ry="0.8" fill="#a4d2ff"/>
                    <ellipse cx="6" cy="2" rx="1.5" ry="0.8" fill="#a4d2ff"/>
                </g>
                <g class="purple-ghost" transform="translate(90, 5)">
                    <circle cx="0" cy="0" r="16" fill="#e0c3fc" opacity="0.3" class="glow-pulse-circle"/>
                    <path d="M -12 6 C -14 -12, 14 -12, 12 6 C 8 4, 4 8, 0 5 C -4 8, -8 4, -12 6 Z" 
                          fill="#ede4fc" stroke="#222" stroke-width="3.2"/>
                    <circle cx="-3" cy="-1" r="1.5" fill="#222"/>
                    <circle cx="4" cy="-1" r="1.5" fill="#222"/>
                    <ellipse cx="-5" cy="2" rx="1.5" ry="0.8" fill="#d2b8f7"/>
                    <ellipse cx="6" cy="2" rx="1.5" ry="0.8" fill="#d2b8f7"/>
                </g>
            </g>
        `,
        // 泡澡贝壳白熊 (海之梦)
        bear_with_shell: () => `
            <g class="topper-group bear-topper" transform="translate(125, -20)">
                <path d="M -5 18 C -12 5, -8 -15, 12 -15 C 32 -15, 38 5, 30 18 Z" 
                      fill="#ffffff" stroke="#222" stroke-width="4.2"/>
                <circle cx="-2" cy="-14" r="5" fill="#ffffff" stroke="#222" stroke-width="3.5"/>
                <circle cx="24" cy="-14" r="5" fill="#ffffff" stroke="#222" stroke-width="3.5"/>
                <circle cx="4" cy="-4" r="2.2" fill="#222"/>
                <circle cx="16" cy="-4" r="2.2" fill="#222"/>
                <ellipse cx="10" cy="0" rx="3.5" ry="2.2" fill="#222"/>
                <g class="bear-shell" transform="translate(10, 10)">
                    <path d="M -12 6 C -14 -8, 14 -8, 12 6 Z" fill="#ff9eb5" stroke="#222" stroke-width="2.8"/>
                    <line x1="0" y1="-5" x2="0" y2="5" stroke="#e06985" stroke-width="2"/>
                </g>
                <g class="bear-floating-bubbles" transform="translate(-40, -10)">
                    <circle cx="0" cy="0" r="8" fill="#9de6ff" stroke="#222" stroke-width="2.8" opacity="0.9"/>
                    <circle cx="16" cy="-8" r="6" fill="#9de6ff" stroke="#222" stroke-width="2.5" opacity="0.9"/>
                    <circle cx="26" cy="4" r="4.5" fill="#9de6ff" stroke="#222" stroke-width="2" opacity="0.9"/>
                </g>
            </g>
        `,
        // 胖胖多肉植物 (幸运盆栽)
        green_succulent: () => `
            <g class="topper-group succulent-topper" transform="translate(120, 2)">
                <g class="succulent-outer-petals">
                    <path d="M -60 12 C -80 -10, -50 -35, -25 -10 Z" fill="#9ecc65" stroke="#222" stroke-width="4.2"/>
                    <path d="M 60 12 C 80 -10, 50 -35, 25 -10 Z" fill="#9ecc65" stroke="#222" stroke-width="4.2"/>
                    <path d="M -30 22 C 0 38, 30 22, 0 10 Z" fill="#8bc34a" stroke="#222" stroke-width="4"/>
                </g>
                <g class="succulent-mid-petals">
                    <path d="M -45 -8 C -65 -30, -30 -50, -10 -20 Z" fill="#b3de78" stroke="#222" stroke-width="3.8"/>
                    <path d="M 45 -8 C 65 -30, 30 -50, 10 -20 Z" fill="#b3de78" stroke="#222" stroke-width="3.8"/>
                    <path d="M -20 -30 C 0 -60, 20 -30, 0 -15 Z" fill="#b3de78" stroke="#222" stroke-width="3.8"/>
                </g>
                <g class="succulent-inner-core">
                    <path d="M -15 -18 C -25 -32, -5 -40, 0 -22 Z" fill="#d2ed9d" stroke="#222" stroke-width="3.2"/>
                    <path d="M 15 -18 C 25 -32, 5 -40, 0 -22 Z" fill="#d2ed9d" stroke="#222" stroke-width="3.2"/>
                    <circle cx="-16" cy="-32" r="3" fill="#ff8ba0"/>
                    <circle cx="16" cy="-32" r="3" fill="#ff8ba0"/>
                    <circle cx="0" cy="-48" r="3.5" fill="#ff8ba0"/>
                </g>
            </g>
        `,
        // 🥜 碧根果坚果碎 (茶颜悦色幽兰拿铁顶饰)
        pecan_nuts: () => `
            <g class="topper-group pecan-nuts-topper" transform="translate(120, -10)">
                <!-- 坚果碎块 1 (左) -->
                <polygon points="-24,10 -16,4 -18,16 -28,14" fill="#9a3412" stroke="#431407" stroke-width="2"/>
                <circle cx="-20" cy="8" r="1.5" fill="#fdba74"/>
                <!-- 坚果碎块 2 (中主块) -->
                <polygon points="-8,2 6,-2 8,12 -6,14" fill="#78350f" stroke="#431407" stroke-width="2.2"/>
                <path d="M -4 4 Q 0 8 4 6" stroke="#fbbf24" stroke-width="1.8" fill="none"/>
                <!-- 坚果碎块 3 (右) -->
                <polygon points="18,8 28,4 26,14 16,16" fill="#9a3412" stroke="#431407" stroke-width="2"/>
                <!-- 小碎颗粒散落 -->
                <circle cx="-12" cy="18" r="2.2" fill="#b45309" stroke="#431407" stroke-width="1.2"/>
                <circle cx="12" cy="16" r="2.5" fill="#b45309" stroke="#431407" stroke-width="1.2"/>
                <circle cx="0" cy="20" r="1.8" fill="#d97706"/>
            </g>
        `,
        // 🍯 焦糖淋酱 (星巴克焦糖玛奇朵 / 喜茶黑糖波波)
        caramel_drizzle: () => `
            <g class="topper-group caramel-drizzle-topper" transform="translate(120, 10)">
                <path d="M -40 2 C -25 -10, -10 12, 5 -4 C 20 10, 35 -8, 45 4" 
                      stroke="#b45309" stroke-width="6" stroke-linecap="round" fill="none"/>
                <path d="M -40 2 C -25 -10, -10 12, 5 -4 C 20 10, 35 -8, 45 4" 
                      stroke="#f59e0b" stroke-width="3" stroke-linecap="round" fill="none"/>
                <circle cx="-8" cy="8" r="2.5" fill="#f59e0b"/>
                <circle cx="22" cy="6" r="2.2" fill="#f59e0b"/>
            </g>
        `,
        // 🌾 熟香黄豆粉 (茶百道豆乳玉麒麟)
        soybean_powder: () => `
            <g class="topper-group soybean-powder-topper" transform="translate(120, 16)">
                <!-- 一层细腻的金黄粉末 -->
                <ellipse cx="0" cy="0" rx="38" ry="12" fill="#ca8a04" opacity="0.35"/>
                <ellipse cx="0" cy="0" rx="32" ry="8" fill="#fde047" opacity="0.6"/>
                <circle cx="-25" cy="-2" r="1.8" fill="#a16207"/>
                <circle cx="-15" cy="3" r="1.5" fill="#ca8a04"/>
                <circle cx="-5" cy="-3" r="2" fill="#ca8a04"/>
                <circle cx="8" cy="2" r="1.6" fill="#a16207"/>
                <circle cx="20" cy="-2" r="2" fill="#ca8a04"/>
                <circle cx="28" cy="3" r="1.5" fill="#a16207"/>
            </g>
        `,
        // 🥀 干红玫瑰碎 (奈雪/茶颜悦色/喜茶)
        dried_rose_petals: () => `
            <g class="topper-group dried-rose-petals-topper" transform="translate(120, 8)">
                <path d="M -22 -4 C -28 4, -18 8, -14 2 Z" fill="#9f1239" stroke="#4c0519" stroke-width="1.8"/>
                <path d="M -4 -8 C -8 2, 4 6, 2 -4 Z" fill="#be123c" stroke="#4c0519" stroke-width="1.8"/>
                <path d="M 16 -6 C 12 4, 24 6, 20 -2 Z" fill="#9f1239" stroke="#4c0519" stroke-width="1.8"/>
                <circle cx="-10" cy="6" r="2.2" fill="#881337"/>
                <circle cx="10" cy="4" r="2" fill="#881337"/>
            </g>
        `,
        // 🍋 鲜切柠檬片 (挂在杯沿的一弯金黄鲜柠檬片，完美挺立在杯口以上)
        lemon_wedge: () => `
            <g class="topper-group lemon-wedge-topper" transform="translate(68, 16) rotate(-18)">
                <!-- 金黄半月柠檬果皮与白筋 (向上拱起挺立在杯口以上) -->
                <path d="M -28 0 A 28 28 0 0 0 28 0 Z" fill="#facc15" stroke="#222" stroke-width="3.2"/>
                <path d="M -24 0 A 24 24 0 0 0 24 0 Z" fill="#ffffff" opacity="0.85"/>
                <!-- 鲜亮金黄果肉扇形区 -->
                <path d="M -21 0 A 21 21 0 0 0 21 0 Z" fill="#fde047"/>
                <!-- 辐射状果肉筋脉与透光水珠 -->
                <line x1="0" y1="0" x2="-12" y2="-15" stroke="#ffffff" stroke-width="1.6"/>
                <line x1="0" y1="0" x2="0" y2="-19" stroke="#ffffff" stroke-width="1.6"/>
                <line x1="0" y1="0" x2="12" y2="-15" stroke="#ffffff" stroke-width="1.6"/>
                <circle cx="-5" cy="-9" r="1.6" fill="#ffffff" opacity="0.9"/>
                <!-- 挂在杯沿的切口小暗线 (紧扣杯沿) -->
                <line x1="0" y1="0" x2="0" y2="8" stroke="#ca8a04" stroke-width="2.5" stroke-linecap="round"/>
            </g>
        `,
        // 🧋 晶莹高透玻璃直吸管 (深入杯底，自适应各杯型物理底部不穿透)
        glass_straw: (containerBottom = 195, containerTop = 30) => {
            const strawBottom = Math.max(containerTop + 40, Math.min(containerBottom - 10, 195));
            const strawHeight = strawBottom - (-55);
            return `
            <g class="topper-group glass-straw-topper" transform="translate(142, 6) rotate(16)">
                <!-- 晶莹高透玻璃直吸管 (深入杯内深处，绝不穿透杯底) -->
                <rect x="-4.5" y="-55" width="9" height="${strawHeight}" rx="4.5" fill="#e0f2fe" opacity="0.75" stroke="#222" stroke-width="2.6"/>
                <line x1="-2" y1="-50" x2="-2" y2="${strawHeight - 65}" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" opacity="0.85"/>
                <ellipse cx="0" cy="-55" rx="4.5" ry="2" fill="#bae6fd" stroke="#222" stroke-width="1.8"/>
            </g>
            `;
        },
        // 💖 爱心吸管 (连续单根粉色吸管，左上到右下倾斜，高挺露出，光洁圆润无突刺)
        heart_straw: (containerBottom = 195, containerTop = 30) => {
            const strawBottom = Math.max(containerTop + 40, Math.min(containerBottom - 10, 195));
            const endX = (96 + (strawBottom - 18) * 0.27).toFixed(1);
            return `
            <g class="topper-group heart-straw-topper">
                <!-- 1. 深入杯底的下半截直管 (连续一根，从打结处斜插至右下(${endX}, ${strawBottom})，绝不穿透杯底) -->
                <g class="straw-lower-tube">
                    <line x1="94" y1="16" x2="${endX}" y2="${strawBottom}" stroke="#222" stroke-width="8" stroke-linecap="round"/>
                    <line x1="94" y1="16" x2="${endX}" y2="${strawBottom}" stroke="#fb7185" stroke-width="5.2" stroke-linecap="round"/>
                    <line x1="92.5" y1="16" x2="${endX - 1.5}" y2="${strawBottom - 1}" stroke="#fbcfe8" stroke-width="1.8" stroke-linecap="round" opacity="0.9"/>
                    <ellipse cx="${endX}" cy="${strawBottom}" rx="2.8" ry="1.4" fill="#fda4af" stroke="#222" stroke-width="1.4"/>
                </g>

                <!-- 2. 向左上方高高挺立探出的饮用端吸管 (连续同根管，管口高挺露出在左上方) -->
                <g class="straw-upper-tube">
                    <line x1="94" y1="18" x2="66" y2="4" stroke="#222" stroke-width="8" stroke-linecap="round"/>
                    <line x1="94" y1="18" x2="66" y2="4" stroke="#fb7185" stroke-width="5.2" stroke-linecap="round"/>
                    <line x1="93" y1="16.5" x2="67" y2="3" stroke="#fbcfe8" stroke-width="1.8" stroke-linecap="round" opacity="0.9"/>
                    <ellipse cx="66" cy="4" rx="3.2" ry="1.8" transform="rotate(-26 66 4)" fill="#fda4af" stroke="#222" stroke-width="1.6"/>
                </g>

                <!-- 3. 中间扭成的立体爱心环 (连续一根自然弯折打结，光洁饱满无任何突刺折痕) -->
                <g class="straw-heart-loop">
                    <!-- 爱心黑边底模 -->
                    <path d="M 94 18 C 76 6, 68 -12, 68 -24 C 68 -38, 84 -40, 94 -26 C 104 -40, 120 -38, 120 -24 C 120 -12, 112 6, 94 18 Z" 
                          fill="none" stroke="#222" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
                    <!-- 爱心粉色管身 -->
                    <path d="M 94 18 C 76 6, 68 -12, 68 -24 C 68 -38, 84 -40, 94 -26 C 104 -40, 120 -38, 120 -24 C 120 -12, 112 6, 94 18 Z" 
                          fill="none" stroke="#fb7185" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/>
                    <!-- 爱心通透内侧粉白高光线 -->
                    <path d="M 94 18 C 76 6, 68 -12, 68 -24 C 68 -38, 84 -40, 94 -26 C 104 -40, 120 -38, 120 -24 C 120 -12, 112 6, 94 18 Z" 
                          fill="none" stroke="#fbcfe8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>

                    <!-- 4. 晶莹树脂/塑料质感柔和圆弧高光 (完全内嵌，绝不刺破管身) -->
                    <!-- 左瓣拱顶亮光 -->
                    <path d="M 74 -26 C 74 -35, 84 -37, 91 -28" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.85"/>
                    <!-- 右瓣拱顶亮光 -->
                    <path d="M 97 -28 C 104 -37, 114 -35, 114 -26" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.85"/>
                    <!-- 左侧外沿通透光影 -->
                    <path d="M 70 -16 C 70 -8, 76 2, 88 12" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round" fill="none" opacity="0.6"/>
                </g>
            </g>
            `;
        },
        // 🌿 鲜薄荷叶 (带着晶莹露珠的清新双生薄荷叶)
        fresh_mint: () => `
            <g class="topper-group fresh-mint-topper" transform="translate(110, 16)">
                <!-- 双生清新薄荷叶与晶莹露珠 -->
                <path d="M 0 4 C -24 -4, -26 -26, 0 -32 C -5 -18, 0 -4, 0 4 Z" fill="#4ade80" stroke="#222" stroke-width="2.6"/>
                <path d="M 0 4 C -14 -8, -15 -22, 0 -32" stroke="#16a34a" stroke-width="1.6" fill="none"/>
                <path d="M 0 4 C 24 -4, 26 -26, 0 -32 C 5 -18, 0 -4, 0 4 Z" fill="#22c55e" stroke="#222" stroke-width="2.6"/>
                <path d="M 0 4 C 14 -8, 15 -22, 0 -32" stroke="#15803d" stroke-width="1.6" fill="none"/>
                <circle cx="-9" cy="-16" r="1.8" fill="#ffffff" opacity="0.85"/>
                <circle cx="7" cy="-12" r="1.5" fill="#ffffff" opacity="0.85"/>
            </g>
        `,
        // 🍒 晶红车厘子 (鲜红欲滴带翠绿果梗的双生小樱桃)
        ruby_cherry: () => `
            <g class="topper-group ruby-cherry-topper" transform="translate(118, 16)">
                <!-- 鲜亮双生车厘子果梗与果实 -->
                <path d="M 0 -35 C -5 -18, -16 -6, -12 6" stroke="#15803d" stroke-width="2.4" stroke-linecap="round" fill="none"/>
                <path d="M 0 -35 C 7 -18, 15 -6, 11 8" stroke="#15803d" stroke-width="2.4" stroke-linecap="round" fill="none"/>
                <!-- 车厘子 1 (左) -->
                <circle cx="-13" cy="6" r="10" fill="#e11d48" stroke="#222" stroke-width="2.6"/>
                <circle cx="-16" cy="3" r="2.5" fill="#ffffff" opacity="0.85"/>
                <!-- 车厘子 2 (右) -->
                <circle cx="11" cy="8" r="11" fill="#be123c" stroke="#222" stroke-width="2.6"/>
                <circle cx="8" cy="4" r="2.8" fill="#ffffff" opacity="0.85"/>
            </g>
        `,
        // 🧇 焦糖脆饼 (金黄酥脆的迷你手作华夫焦糖脆饼)
        biscuit_waffle: () => `
            <g class="topper-group biscuit-waffle-topper" transform="translate(140, 14) rotate(18)">
                <rect x="-16" y="-16" width="32" height="32" rx="5" fill="#f59e0b" stroke="#222" stroke-width="2.8"/>
                <rect x="-11" y="-11" width="9" height="9" rx="2" fill="#d97706" stroke="#92400e" stroke-width="1.2"/>
                <rect x="2" y="-11" width="9" height="9" rx="2" fill="#d97706" stroke="#92400e" stroke-width="1.2"/>
                <rect x="-11" y="2" width="9" height="9" rx="2" fill="#d97706" stroke="#92400e" stroke-width="1.2"/>
                <rect x="2" y="2" width="9" height="9" rx="2" fill="#d97706" stroke="#92400e" stroke-width="1.2"/>
                <path d="M -14 -14 L 14 14" stroke="#ffffff" stroke-width="1.6" opacity="0.4"/>
            </g>
        `,
        // ⛱️ 小黄遮阳伞 (度假海滩经典鸡尾酒折叠迷你纸伞)
        paper_umbrella: () => `
            <g class="topper-group paper-umbrella-topper" transform="translate(86, 8) rotate(-14)">
                <line x1="0" y1="18" x2="0" y2="-22" stroke="#a16207" stroke-width="2.8" stroke-linecap="round"/>
                <path d="M -28 -12 Q 0 -38 28 -12 Q 16 -15 5 -12 Q -5 -15 -16 -12 Z" fill="#fde047" stroke="#222" stroke-width="2.6"/>
                <line x1="0" y1="-30" x2="-16" y2="-12" stroke="#ea580c" stroke-width="1.5"/>
                <line x1="0" y1="-30" x2="0" y2="-12" stroke="#ea580c" stroke-width="1.5"/>
                <line x1="0" y1="-30" x2="16" y2="-12" stroke="#ea580c" stroke-width="1.5"/>
                <circle cx="0" cy="-31" r="2.2" fill="#f97316" stroke="#222" stroke-width="1.4"/>
            </g>
        `,
        // 🍡 炙烤棉花糖串 (微焦拉丝的竹签手串软糯棉花糖)
        marshmallow_skewer: () => `
            <g class="topper-group marshmallow-skewer-topper" transform="translate(134, 10) rotate(22)">
                <line x1="0" y1="26" x2="0" y2="-42" stroke="#ca8a04" stroke-width="2.4" stroke-linecap="round"/>
                <rect x="-8" y="-38" width="16" height="13" rx="3.5" fill="#fffbeb" stroke="#222" stroke-width="2"/>
                <line x1="-4" y1="-32" x2="4" y2="-32" stroke="#b45309" stroke-width="1.8" stroke-linecap="round" opacity="0.8"/>
                <rect x="-8" y="-21" width="16" height="13" rx="3.5" fill="#fef3c7" stroke="#222" stroke-width="2"/>
                <line x1="-4" y1="-15" x2="4" y2="-15" stroke="#b45309" stroke-width="1.8" stroke-linecap="round" opacity="0.8"/>
                <rect x="-8" y="-4" width="16" height="13" rx="3.5" fill="#fffbeb" stroke="#222" stroke-width="2"/>
                <line x1="-4" y1="2" x2="4" y2="2" stroke="#b45309" stroke-width="1.8" stroke-linecap="round" opacity="0.8"/>
            </g>
        `,
        // 🍭 彩虹波板糖 (梦幻旋转彩虹漩涡大棒棒糖，纯白细糖棍显著加长深入杯内，图层位于杯身和奶盖后方)
        rainbow_lollipop: () => `
            <g class="topper-group rainbow-lollipop-topper" transform="translate(108, -32) rotate(15)">
                <!-- 1. 加长纯白细糖棍 (深入杯身深处，扎实圆润) -->
                <rect x="-3.5" y="16" width="7" height="115" rx="3.5" fill="#f8fafc" stroke="#222" stroke-width="3.2" stroke-linecap="round"/>
                <line x1="-1" y1="20" x2="-1" y2="125" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>

                <!-- 2. 俏皮亮黄色丝带蝴蝶结 (带飘带) -->
                <g class="lollipop-bow" transform="translate(0, 22)">
                    <path d="M -2 4 C -6 12, -14 18, -12 24 C -9 20, -4 14, 0 6 Z" fill="#fbbf24" stroke="#222" stroke-width="1.8" stroke-linejoin="round"/>
                    <path d="M 2 4 C 6 12, 14 18, 12 24 C 9 20, 4 14, 0 6 Z" fill="#fbbf24" stroke="#222" stroke-width="1.8" stroke-linejoin="round"/>
                    <ellipse cx="-8" cy="0" rx="7" ry="5" fill="#fde047" stroke="#222" stroke-width="2" transform="rotate(-15 -8 0)"/>
                    <ellipse cx="8" cy="0" rx="7" ry="5" fill="#fde047" stroke="#222" stroke-width="2" transform="rotate(15 8 0)"/>
                    <circle cx="0" cy="0" r="3.2" fill="#f59e0b" stroke="#222" stroke-width="1.8"/>
                </g>

                <!-- 3. 经典六彩旋转漩涡大波板糖圆盘 (R=26) -->
                <g class="lollipop-candy-disk">
                    <circle cx="0" cy="0" r="26" fill="#ffffff" stroke="#222" stroke-width="4.5"/>
                    <!-- 炫彩螺旋花纹 (红、橙、黄、绿、青蓝、紫六色相间旋转) -->
                    <path d="M 0 0 C -12 8, -24 -2, -26 0 A 26 26 0 0 1 -18 -18 C -14 -10, -6 -2, 0 0 Z" fill="#ef4444"/>
                    <path d="M 0 0 C -6 -12, 2 -24, 0 -26 A 26 26 0 0 1 18 -18 C 10 -14, 2 -6, 0 0 Z" fill="#f97316"/>
                    <path d="M 0 0 C 12 -6, 24 2, 26 0 A 26 26 0 0 1 18 18 C 14 10, 6 2, 0 0 Z" fill="#facc15"/>
                    <path d="M 0 0 C 6 12, -2 24, 0 26 A 26 26 0 0 1 -18 18 C -10 14, -2 6, 0 0 Z" fill="#22c55e"/>
                    <path d="M 0 0 C -10 10, -22 14, -25 7 A 26 26 0 0 1 -25 -7 C -16 -4, -6 2, 0 0 Z" fill="#06b6d4"/>
                    <path d="M 0 0 C 10 -10, 22 -14, 25 -7 A 26 26 0 0 1 25 7 C 16 4, 6 -2, 0 0 Z" fill="#a855f7"/>

                    <!-- 4. 旋转漩涡线条勾勒 -->
                    <path d="M 0 0 C -12 8, -24 -2, -26 0" stroke="#222" stroke-width="2.2" stroke-linecap="round" fill="none"/>
                    <path d="M 0 0 C -6 -12, 2 -24, 0 -26" stroke="#222" stroke-width="2.2" stroke-linecap="round" fill="none"/>
                    <path d="M 0 0 C 12 -6, 24 2, 26 0" stroke="#222" stroke-width="2.2" stroke-linecap="round" fill="none"/>
                    <path d="M 0 0 C 6 12, -2 24, 0 26" stroke="#222" stroke-width="2.2" stroke-linecap="round" fill="none"/>
                    <circle cx="0" cy="0" r="26" fill="none" stroke="#222" stroke-width="4.2"/>

                    <!-- 5. 晶莹玻璃糖衣高光弧 (营造晶亮反光) -->
                    <path d="M -16 -18 A 22 22 0 0 1 18 -14" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round" fill="none" opacity="0.8"/>
                    <circle cx="-19" cy="-7" r="2.2" fill="#ffffff" opacity="0.85"/>
                    <circle cx="0" cy="0" r="3.5" fill="#ffffff" stroke="#222" stroke-width="1.8"/>
                </g>
            </g>
        `,
        // ❄️ 冰雪晶花 (摩羯座与冰雪奇缘艾莎女王专属：晶莹剔透的高光六角对称手绘冰晶雪花)
        ice_snowflake: () => `
            <g class="topper-group ice-snowflake-topper" transform="translate(120, 6)">
                <!-- 1. 冰雪微光外晕环 -->
                <circle cx="0" cy="0" r="28" fill="#38bdf8" opacity="0.18" class="glow-pulse-circle"/>
                <circle cx="0" cy="0" r="18" fill="#e0f2fe" opacity="0.35"/>

                <!-- 2. 六角冰晶主干与对称分枝 (利用旋转绘制6个对称分支) -->
                ${[0, 60, 120, 180, 240, 300].map(deg => `
                    <g transform="rotate(${deg})">
                        <!-- 主冰柱 (长 26px) -->
                        <line x1="0" y1="0" x2="0" y2="-25" stroke="#222" stroke-width="3" stroke-linecap="round"/>
                        <line x1="0" y1="0" x2="0" y2="-25" stroke="#bae6fd" stroke-width="1.8" stroke-linecap="round"/>
                        
                        <!-- 顶端菱形冰晶尖峰 -->
                        <polygon points="0,-29 3.5,-23 0,-21 -3.5,-23" fill="#e0f2fe" stroke="#222" stroke-width="1.5"/>
                        <polygon points="0,-28 2.2,-23 0,-22 -2.2,-23" fill="#ffffff"/>

                        <!-- 外侧羽状对称冰刺 (离中心约 16px 处) -->
                        <line x1="0" y1="-16" x2="-7" y2="-21" stroke="#222" stroke-width="2.2" stroke-linecap="round"/>
                        <line x1="0" y1="-16" x2="-7" y2="-21" stroke="#38bdf8" stroke-width="1.4" stroke-linecap="round"/>
                        <line x1="0" y1="-16" x2="7" y2="-21" stroke="#222" stroke-width="2.2" stroke-linecap="round"/>
                        <line x1="0" y1="-16" x2="7" y2="-21" stroke="#38bdf8" stroke-width="1.4" stroke-linecap="round"/>

                        <!-- 内侧小对称冰刺 (离中心约 9px 处) -->
                        <line x1="0" y1="-9" x2="-5" y2="-13" stroke="#222" stroke-width="2" stroke-linecap="round"/>
                        <line x1="0" y1="-9" x2="-5" y2="-13" stroke="#e0f2fe" stroke-width="1.2" stroke-linecap="round"/>
                        <line x1="0" y1="-9" x2="5" y2="-13" stroke="#222" stroke-width="2" stroke-linecap="round"/>
                        <line x1="0" y1="-9" x2="5" y2="-13" stroke="#e0f2fe" stroke-width="1.2" stroke-linecap="round"/>
                    </g>
                `).join("")}

                <!-- 3. 中心正六边形晶核 -->
                <polygon points="0,-7 6,-3.5 6,3.5 0,7 -6,3.5 -6,-3.5" fill="#bae6fd" stroke="#222" stroke-width="2"/>
                <polygon points="0,-5 4.2,-2.5 4.2,2.5 0,5 -4.2,2.5 -4.2,-2.5" fill="#ffffff"/>

                <!-- 4. 中心璀璨反光星点 -->
                <circle cx="0" cy="0" r="2" fill="#38bdf8"/>
                <circle cx="-1.5" cy="-1.5" r="1.2" fill="#ffffff"/>
            </g>
        `,
        // 🏹 烈焰金弓箭 (白羊座·赤火飞箭：稳稳燃起于液面之上，大气烈焰 + 精致反曲金长弓 + 蓄势破空羽箭与火星)
        blazing_bow: () => `
            <g class="topper-group blazing-bow-topper" transform="scale(1.08)">
                <!-- 外层红橙炽焰 (底边精准压在 y=+4 贴合液面，绝不悬空) -->
                <path d="M -56 4 C -64 -16, -42 -26, -34 -46 C -24 -32, -14 -28, -10 -54 C 2 -36, 12 -32, 18 -50 C 28 -30, 44 -26, 42 -10 C 56 -16, 62 -4, 54 4 Q 0 10 -56 4 Z"
                      fill="#ef4444" stroke="#222" stroke-width="3.2" stroke-linejoin="round"/>
                <!-- 中层金橙烈焰 -->
                <path d="M -42 4 C -46 -10, -30 -20, -24 -35 C -16 -24, -8 -22, -4 -42 C 6 -26, 14 -24, 18 -36 C 26 -20, 38 -12, 36 4 Q 0 8 -42 4 Z"
                      fill="#fb923c"/>
                <!-- 内芯明黄炙光 -->
                <path d="M -26 4 C -28 -6, -16 -14, -10 -24 C -4 -16, 4 -22, 8 -28 C 16 -16, 26 -8, 22 4 Z"
                      fill="#fef08a"/>
                <!-- 精致反曲鎏金长弓 -->
                <path d="M -44 -4 C -36 -18, -22 -28, 0 -30 C 22 -28, 36 -18, 44 -4" stroke="#222" stroke-width="8.5" stroke-linecap="round" fill="none"/>
                <path d="M -44 -4 C -36 -18, -22 -28, 0 -30 C 22 -28, 36 -18, 44 -4" stroke="#facc15" stroke-width="4.5" stroke-linecap="round" fill="none"/>
                <!-- 弓柄红皮革缠绕 -->
                <rect x="-5" y="-33" width="10" height="6" rx="2" fill="#991b1b" stroke="#222" stroke-width="1.8"/>
                <!-- 紧绷纯白弓弦 (略微拉满蓄力感) -->
                <path d="M -44 -4 L -6 4 L 44 -4" stroke="#ffffff" stroke-width="2.2" fill="none"/>
                <!-- 搭弦待发的鎏金烈焰羽箭 (斜向右上破空而出) -->
                <g transform="translate(4, -14) rotate(-26)">
                    <line x1="-42" y1="0" x2="46" y2="0" stroke="#222" stroke-width="5.5" stroke-linecap="round"/>
                    <line x1="-42" y1="0" x2="46" y2="0" stroke="#fef08a" stroke-width="2.6" stroke-linecap="round"/>
                    <!-- 锐利三棱金箭头 -->
                    <polygon points="52,0 38,-8 41,0 38,8" fill="#facc15" stroke="#222" stroke-width="2.2" stroke-linejoin="round"/>
                    <!-- 绯红箭尾羽翎 -->
                    <polygon points="-42,0 -34,-8 -26,-6 -32,0 -26,6 -34,8" fill="#dc2626" stroke="#222" stroke-width="1.8" stroke-linejoin="round"/>
                </g>
                <!-- 飞溅炽热火星 -->
                <circle cx="-48" cy="-34" r="2.8" fill="#fde047"/>
                <circle cx="46" cy="-38" r="2.5" fill="#fb923c"/>
                <circle cx="28" cy="-54" r="2.2" fill="#fef08a"/>
                <circle cx="-20" cy="-54" r="2" fill="#fde047"/>
            </g>
        `,
        // 🌹 玻璃罩红玫瑰与古籍 (金牛座·金色圆舞：大气晶莹水晶钟罩 + 盛开立体红玫瑰 + 复古酒红精装书与金丝书签，稳坐沙顶！)
        rose_cloche: () => `
            <g class="topper-group rose-cloche-topper">
                <!-- 右侧：斜靠的厚实酒红金装古籍书本 -->
                <g transform="translate(36, -4) rotate(12)">
                    <path d="M -22 -10 L 20 -10 L 24 6 L -18 6 Z" fill="#fef9c3" stroke="#222" stroke-width="2.4" stroke-linejoin="round"/>
                    <path d="M -24 -12 L 18 -12 L 22 -5 L -20 -5 Z" fill="#7c2d12" stroke="#222" stroke-width="2.4" stroke-linejoin="round"/>
                    <path d="M -22 3 L 22 3 L 24 9 L -20 9 Z" fill="#7c2d12" stroke="#222" stroke-width="2.4" stroke-linejoin="round"/>
                    <!-- 垂落书页外的金色丝带书签 -->
                    <path d="M 6 6 L 10 17 L 5 14 L 1 17 Z" fill="#facc15" stroke="#222" stroke-width="1.5"/>
                    <line x1="-14" y1="-8.5" x2="12" y2="-8.5" stroke="#facc15" stroke-width="1.6"/>
                </g>
                <!-- 居中偏左：真爱玻璃钟罩与不凋红玫瑰 -->
                <g transform="translate(-10, 0)">
                    <!-- 钟罩内柔和金光晕 -->
                    <ellipse cx="0" cy="-24" rx="18" ry="22" fill="#fef08a" opacity="0.32"/>
                    <!-- 翠绿花茎与叶片 -->
                    <path d="M 0 0 Q 4 -12 0 -24" stroke="#15803d" stroke-width="3.2" stroke-linecap="round" fill="none"/>
                    <path d="M 1 -10 C 10 -12, 13 -18, 7 -19 C 3 -18, 1 -13, 1 -10 Z" fill="#22c55e" stroke="#222" stroke-width="1.6"/>
                    <path d="M -1 -14 C -9 -16, -11 -21, -6 -22 C -2 -21, -1 -16, -1 -14 Z" fill="#22c55e" stroke="#222" stroke-width="1.6"/>
                    <!-- 飘落在托盘边的一片红花瓣 -->
                    <path d="M 9 -2 C 14 -6, 17 -1, 13 2 C 10 3, 7 0, 9 -2 Z" fill="#ef4444" stroke="#222" stroke-width="1.4"/>
                    <!-- 娇艳多瓣立体大红玫瑰 -->
                    <g transform="translate(0, -28)">
                        <circle cx="0" cy="0" r="12" fill="#dc2626" stroke="#222" stroke-width="2.5"/>
                        <path d="M -7 -4 C -3 -10, 6 -10, 8 -3 C 9 4, 2 8, -4 6 C -9 4, -9 -2, -5 -4" fill="#b91c1c" stroke="#222" stroke-width="1.8"/>
                        <path d="M -3 -2 C 1 -6, 5 -2, 4 2 C 2 5, -2 4, -3 -2 Z" fill="#f87171"/>
                        <circle cx="-1.5" cy="-1.5" r="2" fill="#fee2e2"/>
                    </g>
                    <!-- 晶莹高拱玻璃钟罩 -->
                    <path d="M -25 2 L -25 -32 C -25 -54, 25 -54, 25 -32 L 25 2 Z"
                          fill="#e0f2fe" fill-opacity="0.36" stroke="#222" stroke-width="2.8" stroke-linejoin="round"/>
                    <!-- 玻璃弧面柔亮反光高光 -->
                    <path d="M -18 -2 L -18 -30 C -18 -44, -4 -48, 4 -48" stroke="#ffffff" stroke-width="3.6" stroke-linecap="round" fill="none" opacity="0.88"/>
                    <circle cx="15" cy="-36" r="2.2" fill="#ffffff" opacity="0.85"/>
                    <!-- 钟罩顶鎏金圆珠提手 -->
                    <circle cx="0" cy="-52" r="4.8" fill="#facc15" stroke="#222" stroke-width="2.2"/>
                    <circle cx="-1.5" cy="-53.5" r="1.4" fill="#ffffff"/>
                    <!-- 华丽复古鎏金底座托盘 -->
                    <ellipse cx="0" cy="2" rx="30" ry="6.5" fill="#ca8a04" stroke="#222" stroke-width="2.6"/>
                    <ellipse cx="0" cy="0.5" rx="24" ry="3.5" fill="#facc15" opacity="0.85"/>
                </g>
                <!-- 闪耀魔法金星 -->
                <path d="M -44 -34 L -42 -30 L -38 -28 L -42 -26 L -44 -22 L -46 -26 L -50 -28 L -46 -30 Z" fill="#fde047"/>
                <path d="M 28 -42 L 30 -39 L 33 -37 L 30 -35 L 28 -32 L 26 -35 L 23 -37 L 26 -39 Z" fill="#fef08a"/>
            </g>
        `,
        // 🐰 探头白兔与叠放茶杯 (双子座·镜境茶会：软萌红领结小白兔探头 + 两只叠放摇晃的仙境碎花迷你茶杯，稳坐棉花糖顶！)
        bunny_and_teacups: () => `
            <g class="topper-group bunny-teacups-topper">
                <!-- 左侧：探头软萌小白兔 (带仙境红领结) -->
                <g transform="translate(-28, -4)">
                    <!-- 左长兔耳 (优雅微垂) -->
                    <path d="M -9 -14 C -22 -30, -24 -48, -13 -52 C -5 -52, -1 -32, -3 -14 Z" fill="#ffffff" stroke="#222" stroke-width="2.6" stroke-linejoin="round"/>
                    <path d="M -9 -18 C -17 -30, -18 -44, -12 -46 C -8 -46, -5 -32, -5 -18 Z" fill="#fbcfe8"/>
                    <!-- 右长兔耳 -->
                    <path d="M 3 -14 C 2 -32, 8 -50, 16 -50 C 24 -48, 18 -30, 9 -14 Z" fill="#ffffff" stroke="#222" stroke-width="2.6" stroke-linejoin="round"/>
                    <path d="M 5 -18 C 5 -30, 10 -44, 15 -44 C 18 -42, 14 -30, 8 -18 Z" fill="#fbcfe8"/>
                    <!-- 探出的小圆肩与红领结 -->
                    <path d="M -16 4 C -16 -6, 16 -6, 16 4 Z" fill="#ffffff" stroke="#222" stroke-width="2.6"/>
                    <!-- 圆滚滚白兔脑袋 -->
                    <ellipse cx="0" cy="-9" rx="16" ry="13" fill="#ffffff" stroke="#222" stroke-width="2.8"/>
                    <!-- 萌萌眼睛、粉腮红与三瓣嘴 -->
                    <circle cx="-5.5" cy="-11" r="2.2" fill="#1e1e1e"/>
                    <circle cx="5.5" cy="-11" r="2.2" fill="#1e1e1e"/>
                    <circle cx="-6.2" cy="-11.8" r="0.7" fill="#ffffff"/>
                    <circle cx="4.8" cy="-11.8" r="0.7" fill="#ffffff"/>
                    <ellipse cx="-10" cy="-7" rx="3" ry="1.8" fill="#f9a8d4" opacity="0.75"/>
                    <ellipse cx="10" cy="-7" rx="3" ry="1.8" fill="#f9a8d4" opacity="0.75"/>
                    <polygon points="0,-7.5 -2.2,-5.2 2.2,-5.2" fill="#f43f5e"/>
                    <path d="M -3 -4 Q 0 -2 3 -4" stroke="#222" stroke-width="1.5" stroke-linecap="round" fill="none"/>
                    <!-- 仙境小蝴蝶结领结 -->
                    <polygon points="0,3 -7,-1 -6,6" fill="#ef4444" stroke="#222" stroke-width="1.6"/>
                    <polygon points="0,3 7,-1 6,6" fill="#ef4444" stroke="#222" stroke-width="1.6"/>
                    <circle cx="0" cy="3" r="2.2" fill="#fde047" stroke="#222" stroke-width="1.4"/>
                </g>
                <!-- 右侧：两只摇摇欲坠叠放的仙境迷你碎花茶杯 -->
                <g transform="translate(26, -6)">
                    <!-- 下杯托碟与天蓝小茶杯 -->
                    <ellipse cx="0" cy="6" rx="22" ry="5" fill="#fbcfe8" stroke="#222" stroke-width="2.4"/>
                    <path d="M -15 -10 C -13 6, 13 6, 15 -10 Z" fill="#e0f2fe" stroke="#222" stroke-width="2.6" stroke-linejoin="round"/>
                    <ellipse cx="0" cy="-10" rx="15" ry="3.8" fill="#bae6fd" stroke="#222" stroke-width="2"/>
                    <path d="M 14 -6 C 22 -6, 22 3, 12 3" stroke="#222" stroke-width="2.4" fill="none"/>
                    <circle cx="-4" cy="-2" r="2.2" fill="#f43f5e"/>
                    <circle cx="4" cy="-1" r="2" fill="#facc15"/>
                    <!-- 上层倾斜叠放的薰衣草紫小茶杯 -->
                    <g transform="translate(4, -22) rotate(18)">
                        <ellipse cx="0" cy="9" rx="15" ry="3.6" fill="#fef08a" stroke="#222" stroke-width="2"/>
                        <path d="M -11 -4 C -9 8, 9 8, 11 -4 Z" fill="#e9d5ff" stroke="#222" stroke-width="2.4" stroke-linejoin="round"/>
                        <ellipse cx="0" cy="-4" rx="11" ry="3" fill="#d8b4fe" stroke="#222" stroke-width="1.8"/>
                        <path d="M -11 -1 C -17 -1, -17 6, -9 6" stroke="#222" stroke-width="2" fill="none"/>
                        <circle cx="0" cy="2" r="2" fill="#f43f5e"/>
                    </g>
                </g>
                <!-- 魔法小星点 -->
                <circle cx="0" cy="-40" r="2.2" fill="#fde047"/>
                <circle cx="48" cy="-32" r="2" fill="#f9a8d4"/>
            </g>
        `,
        // 🧜‍♀️ 探水人鱼尾 (巨蟹座·人鱼潮汐：重绘华丽翡翠渐变S型美人鱼尾 + 飘逸薄纱双瓣大尾鳍 + 浪花与紫贝壳，彻底告别小绿树！)
        mermaid_tail: () => `
            <g class="topper-group mermaid-tail-topper">
                <!-- 液面溅起的半透明白沫浪花环 -->
                <ellipse cx="4" cy="2" rx="44" ry="8" fill="#e0f2fe" opacity="0.82" stroke="#222" stroke-width="2.4"/>
                <path d="M -30 0 C -36 -8, -24 -12, -20 -4 C -12 -10, -2 -6, -4 0" fill="#ffffff" stroke="#222" stroke-width="2" stroke-linejoin="round"/>
                <path d="M 22 0 C 26 -9, 38 -8, 34 0" fill="#ffffff" stroke="#222" stroke-width="2" stroke-linejoin="round"/>
                <!-- 优雅S型跃出水面的翡翠美人鱼尾 -->
                <g transform="translate(4, 2)">
                    <!-- 曼妙弯曲的鱼尾身躯 (由粗到细流畅收腰至尾柄) -->
                    <path d="M -18 0 C -20 -16, -6 -26, 4 -38 C 12 -34, 8 -14, 14 0 Z"
                          fill="#10b981" stroke="#222" stroke-width="3" stroke-linejoin="round"/>
                    <!-- 鱼尾高光过渡面 -->
                    <path d="M -12 -2 C -13 -15, -3 -24, 4 -34 C 4 -24, 0 -12, 2 -2 Z" fill="#34d399" opacity="0.85"/>
                    <!-- 细腻鱼鳞弧纹 -->
                    <path d="M -10 -8 Q -4 -12 2 -8 M -6 -16 Q 0 -20 6 -16 M -2 -24 Q 3 -27 7 -24 M -12 -2 Q -6 -6 0 -2"
                          stroke="#047857" stroke-width="1.8" stroke-linecap="round" fill="none"/>
                    <!-- 宽大灵动飘逸双瓣薄纱尾鳍 -->
                    <g transform="translate(4, -37) rotate(-8)">
                        <!-- 左瓣优美飘逸大尾鳍 -->
                        <path d="M 0 0 C -14 -16, -34 -18, -38 -2 C -32 4, -22 2, -16 6 C -8 6, -2 4, 0 0 Z"
                              fill="#6ee7b7" stroke="#222" stroke-width="2.6" stroke-linejoin="round"/>
                        <path d="M -3 -1 C -14 -10, -26 -10, -31 -2 M -4 1 C -14 -4, -22 -3, -26 2" stroke="#059669" stroke-width="1.5" stroke-linecap="round" fill="none"/>
                        <!-- 右瓣翘扬飘逸大尾鳍 -->
                        <path d="M 0 0 C 8 -20, 28 -26, 36 -12 C 32 -4, 22 -4, 18 2 C 10 4, 4 3, 0 0 Z"
                              fill="#5eead4" stroke="#222" stroke-width="2.6" stroke-linejoin="round"/>
                        <path d="M 3 -1 C 10 -12, 22 -16, 29 -10 M 4 1 C 12 -6, 20 -8, 25 -4" stroke="#0d9488" stroke-width="1.5" stroke-linecap="round" fill="none"/>
                        <!-- 尾鳍连接处珍珠星芒 -->
                        <circle cx="0" cy="0" r="3.4" fill="#fef08a" stroke="#222" stroke-width="1.6"/>
                        <circle cx="-1" cy="-1" r="1" fill="#ffffff"/>
                    </g>
                </g>
                <!-- 左侧精致爱丽儿紫扇贝与珍珠饰物 -->
                <g transform="translate(-32, -2) rotate(-14)">
                    <path d="M -11 6 C -13 -4, -6 -12, 0 -10 C 6 -12, 13 -4, 11 6 Z" fill="#c084fc" stroke="#222" stroke-width="2.2" stroke-linejoin="round"/>
                    <path d="M 0 6 L -5 -6 M 0 6 L 0 -8 M 0 6 L 5 -6" stroke="#7e22ce" stroke-width="1.3"/>
                    <circle cx="0" cy="2" r="2.2" fill="#ffffff"/>
                </g>
                <!-- 跃动水花小水珠与星芒 -->
                <circle cx="38" cy="-22" r="3" fill="#ffffff" stroke="#38bdf8" stroke-width="1.4"/>
                <circle cx="-26" cy="-24" r="2.5" fill="#ffffff" stroke="#38bdf8" stroke-width="1.2"/>
                <path d="M 22 -52 L 24 -48 L 28 -46 L 24 -44 L 22 -40 L 20 -44 L 16 -46 L 20 -48 Z" fill="#fef08a"/>
            </g>
        `,
        // 👑 金鬃焦糖雪顶与皇冠 (狮子座·荣耀王冠：蓬松暖金雄狮鬃毛自然融合奶盖 + 正中大气纯金镶宝石王者王冠！)
        lion_crown: () => `
            <g class="topper-group lion-crown-topper">
                <!-- 蓬松霸气的焦糖金雄狮鬃毛云团 (精准贴合勃艮第收口奶盖宽度，不再臃肿外扩) -->
                <path d="M -52 6
                         C -58 -4, -52 -18, -36 -20
                         C -32 -32, -14 -34, -4 -26
                         C 6 -36, 26 -34, 32 -22
                         C 48 -24, 58 -10, 52 2
                         C 56 10, 44 14, 34 12
                         C 12 15, -18 15, -42 12
                         C -50 12, -54 10, -52 6 Z"
                      fill="#f59e0b" stroke="#222" stroke-width="3.2" stroke-linejoin="round"/>
                <!-- 鬃毛层次感暖金卷弧高光 -->
                <path d="M -38 2 C -42 -8, -30 -16, -18 -14 C -8 -22, 12 -22, 22 -14 C 36 -14, 44 -4, 36 4"
                      stroke="#fde047" stroke-width="3.2" stroke-linecap="round" fill="none" opacity="0.9"/>
                <path d="M -22 6 Q 0 11 22 6" stroke="#b45309" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.55"/>
                <!-- 居中微昂的华丽纯金王者皇冠 -->
                <g transform="translate(0, -34) rotate(-4)">
                    <!-- 皇冠背后暗红天鹅绒内衬 -->
                    <path d="M -22 6 C -22 -10, 22 -10, 22 6 Z" fill="#b91c1c" stroke="#222" stroke-width="2"/>
                    <!-- 五峰璀璨纯金冠体 -->
                    <polygon points="-24,10 24,10 26,-8 14,1 11,-14 0,-2 -11,-14 -14,1 -26,-8"
                             fill="#facc15" stroke="#222" stroke-width="2.8" stroke-linejoin="round"/>
                    <!-- 中央最高主峰 -->
                    <polygon points="-8,4 0,-18 8,4" fill="#fde047" stroke="#222" stroke-width="2.4" stroke-linejoin="round"/>
                    <!-- 皇冠厚实金底带与红蓝绿宝石 -->
                    <rect x="-24" y="4" width="48" height="7" rx="2" fill="#eab308" stroke="#222" stroke-width="2.2"/>
                    <circle cx="0" cy="7.5" r="2.6" fill="#ef4444" stroke="#222" stroke-width="1"/>
                    <circle cx="-13" cy="7.5" r="2" fill="#3b82f6" stroke="#222" stroke-width="1"/>
                    <circle cx="13" cy="7.5" r="2" fill="#3b82f6" stroke="#222" stroke-width="1"/>
                    <!-- 冠顶红宝与金珠 -->
                    <circle cx="0" cy="-19" r="3.4" fill="#ef4444" stroke="#222" stroke-width="1.6"/>
                    <circle cx="-11" cy="-15" r="2.4" fill="#fef08a" stroke="#222" stroke-width="1.4"/>
                    <circle cx="11" cy="-15" r="2.4" fill="#fef08a" stroke="#222" stroke-width="1.4"/>
                    <circle cx="-26" cy="-9" r="2.4" fill="#ef4444" stroke="#222" stroke-width="1.4"/>
                    <circle cx="26" cy="-9" r="2.4" fill="#ef4444" stroke="#222" stroke-width="1.4"/>
                </g>
                <!-- 荣耀金芒星辉 -->
                <path d="M -38 -42 L -36 -38 L -32 -36 L -36 -34 L -38 -30 L -40 -34 L -44 -36 L -40 -38 Z" fill="#fef08a"/>
                <path d="M 38 -40 L 40 -36 L 44 -34 L 40 -32 L 38 -28 L 36 -32 L 32 -34 L 36 -36 Z" fill="#fde047"/>
            </g>
        `,
        // 🍎 雪顶红苹果与红蝴蝶结 (处女座·苹果初雪：去掉多余重复白底，饱满童话大红苹果 + 双朵白雏菊苹果花 + 精致红白波点丝带大蝴蝶结)
        apple_flower_bow: () => `
            <g class="topper-group apple-flower-bow-topper">
                <!-- 居中饱满圆润的童话大红苹果 (稳稳坐落雪顶) -->
                <g transform="translate(-4, -18)">
                    <path d="M -21 6 C -24 -12, -10 -22, 0 -14 C 10 -22, 24 -12, 21 6 C 18 20, 6 22, 0 18 C -6 22, -18 20, -21 6 Z"
                          fill="#ef4444" stroke="#222" stroke-width="3" stroke-linejoin="round"/>
                    <!-- 苹果右侧暖暗阴影增强立体感 -->
                    <path d="M 6 -13 C 16 -14, 21 -4, 18 8 C 16 16, 8 19, 3 16 C 10 12, 13 0, 6 -13 Z" fill="#dc2626" opacity="0.65"/>
                    <!-- 苹果深棕果梗与两片嫩绿小叶 -->
                    <path d="M 0 -14 Q 3 -24 8 -28" stroke="#78350f" stroke-width="3.2" stroke-linecap="round" fill="none"/>
                    <path d="M 3 -20 C 12 -26, 20 -22, 16 -15 C 11 -12, 5 -16, 3 -20 Z" fill="#22c55e" stroke="#222" stroke-width="2" stroke-linejoin="round"/>
                    <path d="M 6 -19 Q 11 -19 14 -17" stroke="#15803d" stroke-width="1.3" fill="none"/>
                    <!-- 苹果诱人晶亮弧形高光 -->
                    <path d="M -13 -4 C -14 -10, -9 -14, -5 -13" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" fill="none" opacity="0.9"/>
                    <circle cx="-13" cy="2" r="2" fill="#ffffff" opacity="0.85"/>
                </g>
                <!-- 左侧两朵精致洁白苹果花 (白雏菊) -->
                <g transform="translate(-38, -2)">
                    ${[0, 72, 144, 216, 288].map(deg => `
                        <circle cx="${(7.2 * Math.cos(deg * Math.PI / 180)).toFixed(1)}" cy="${(7.2 * Math.sin(deg * Math.PI / 180)).toFixed(1)}" r="4.8" fill="#ffffff" stroke="#222" stroke-width="1.8"/>
                    `).join("")}
                    <circle cx="0" cy="0" r="3.6" fill="#facc15" stroke="#222" stroke-width="1.5"/>
                </g>
                <g transform="translate(-26, -16) scale(0.68)">
                    ${[0, 72, 144, 216, 288].map(deg => `
                        <circle cx="${(7 * Math.cos(deg * Math.PI / 180)).toFixed(1)}" cy="${(7 * Math.sin(deg * Math.PI / 180)).toFixed(1)}" r="4.6" fill="#ffffff" stroke="#222" stroke-width="2"/>
                    `).join("")}
                    <circle cx="0" cy="0" r="3.5" fill="#fde047" stroke="#222" stroke-width="1.6"/>
                </g>
                <!-- 右侧饱满蓬松的白雪公主红白波点丝带大蝴蝶结 -->
                <g transform="translate(32, -4) rotate(10)">
                    <!-- 飘逸丝带尾 -->
                    <path d="M -2 3 L -11 18 L -4 15 L 0 18 L 2 4 Z" fill="#dc2626" stroke="#222" stroke-width="2" stroke-linejoin="round"/>
                    <path d="M 2 3 L 13 17 L 7 15 L 4 18 L -1 4 Z" fill="#dc2626" stroke="#222" stroke-width="2" stroke-linejoin="round"/>
                    <!-- 饱满圆润左右蝶翼 -->
                    <path d="M -2 0 C -16 -14, -24 -6, -20 4 C -18 12, -8 10, -2 2 Z" fill="#ef4444" stroke="#222" stroke-width="2.4" stroke-linejoin="round"/>
                    <path d="M 2 0 C 16 -14, 24 -6, 20 4 C 18 12, 8 10, 2 2 Z" fill="#ef4444" stroke="#222" stroke-width="2.4" stroke-linejoin="round"/>
                    <!-- 复古白波点 -->
                    <circle cx="-12" cy="-2" r="2" fill="#ffffff"/>
                    <circle cx="-10" cy="5" r="1.6" fill="#ffffff"/>
                    <circle cx="12" cy="-2" r="2" fill="#ffffff"/>
                    <circle cx="10" cy="5" r="1.6" fill="#ffffff"/>
                    <!-- 中心丝带结 -->
                    <circle cx="0" cy="1" r="4.5" fill="#b91c1c" stroke="#222" stroke-width="2"/>
                    <circle cx="-1" cy="0" r="1.4" fill="#ffffff"/>
                </g>
            </g>
        `,
        // 👑 晨曦皇冠与飞舞花瓣 (天秤座·蔷薇晨梦：高雅对称镂空金公主发冠端戴于云朵之巅 + 漫天轻盈玫瑰花瓣)
        tiara_and_petals: () => `
            <g class="topper-group tiara-petals-topper" transform="translate(0, -6)">
                <!-- 优雅对称的睡美人镂空鎏金公主发冠 (Tiara) -->
                <g transform="translate(0, -10)">
                    <!-- 柔光晕衬托发冠 -->
                    <ellipse cx="0" cy="-6" rx="28" ry="14" fill="#fef08a" opacity="0.32"/>
                    <!-- 主发冠精致五峰镂空拱形 -->
                    <path d="M -24 6 L -22 -4 L -12 2 L -10 -12 L -3 0 L 0 -18 L 3 0 L 10 -12 L 12 2 L 22 -4 L 24 6 Q 0 11 -24 6 Z"
                          fill="#facc15" stroke="#222" stroke-width="2.4" stroke-linejoin="round"/>
                    <!-- 发冠高光金丝底托 -->
                    <path d="M -22 6 Q 0 10 22 6" stroke="#b45309" stroke-width="2" fill="none"/>
                    <!-- 中央爱心粉晶宝石与珍珠顶珠 -->
                    <polygon points="0,-6 3.5,-2 0,3 -3.5,-2" fill="#f43f5e" stroke="#222" stroke-width="1.2"/>
                    <circle cx="0" cy="-19" r="2.8" fill="#ffe4e6" stroke="#222" stroke-width="1.4"/>
                    <circle cx="-10" cy="-13" r="2" fill="#fde047" stroke="#222" stroke-width="1.2"/>
                    <circle cx="10" cy="-13" r="2" fill="#fde047" stroke="#222" stroke-width="1.2"/>
                    <circle cx="-22" cy="-5" r="1.8" fill="#fda4af" stroke="#222" stroke-width="1.1"/>
                    <circle cx="22" cy="-5" r="1.8" fill="#fda4af" stroke="#222" stroke-width="1.1"/>
                </g>
                <!-- 轻盈飞舞于发冠四周的精致玫瑰花瓣 (优雅留白不遮挡云朵) -->
                <g transform="translate(-34, -24) rotate(-25)">
                    <path d="M -6 0 C -8 -7, 4 -9, 7 -2 C 9 4, -2 6, -6 0 Z" fill="#fda4af" stroke="#222" stroke-width="1.8"/>
                </g>
                <g transform="translate(34, -26) rotate(22)">
                    <path d="M -6 0 C -8 -7, 4 -9, 7 -2 C 9 4, -2 6, -6 0 Z" fill="#fb7185" stroke="#222" stroke-width="1.8"/>
                </g>
                <g transform="translate(-26, -38) rotate(12) scale(0.75)">
                    <path d="M -6 0 C -8 -7, 4 -9, 7 -2 C 9 4, -2 6, -6 0 Z" fill="#ffe4e6" stroke="#222" stroke-width="2"/>
                </g>
                <g transform="translate(26, -40) rotate(-18) scale(0.75)">
                    <path d="M -6 0 C -8 -7, 4 -9, 7 -2 C 9 4, -2 6, -6 0 Z" fill="#f43f5e" stroke="#222" stroke-width="2"/>
                </g>
                <!-- 晨曦星芒 -->
                <path d="M 0 -42 L 2 -38 L 6 -36 L 2 -34 L 0 -30 L -2 -34 L -6 -36 L -2 -38 Z" fill="#fef08a"/>
            </g>
        `,
        // 🦹‍♀️ 黑魔女双角与绿魔杖 (天蝎座·暗夜魔咒：霸气外扩优雅卷曲的黑魔女双角 + 中心紫晶额饰 + 乌鸦金爪翡翠魔珠权杖)
        horns_and_scepter: () => `
            <g class="topper-group horns-scepter-topper">
                <!-- 底部幽绿魔法烟雾光环 -->
                <ellipse cx="0" cy="2" rx="44" ry="8" fill="#22c55e" opacity="0.32"/>
                <!-- 经典黑魔女玛瑟菲森特优雅弯曲双角 (先外展再向内微卷收尖，气场十足绝不像筷子) -->
                <path d="M -8 4 C -24 2, -46 -12, -46 -32 C -46 -46, -34 -56, -24 -52 C -32 -44, -30 -30, -20 -20 C -12 -12, -4 -4, 0 4 Z"
                      fill="#1e112a" stroke="#11081a" stroke-width="3" stroke-linejoin="round"/>
                <path d="M 8 4 C 24 2, 46 -12, 46 -32 C 46 -46, 34 -56, 24 -52 C 32 -44, 30 -30, 20 -20 C 12 -12, 4 -4, 0 4 Z"
                      fill="#1e112a" stroke="#11081a" stroke-width="3" stroke-linejoin="round"/>
                <!-- 双角暗紫罗兰螺纹纹理高光 -->
                <path d="M -28 -14 C -24 -18, -18 -14, -18 -10 M -38 -26 C -33 -30, -28 -26, -28 -22 M -40 -40 C -35 -42, -31 -39, -31 -36"
                      stroke="#9333ea" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.85"/>
                <path d="M 28 -14 C 24 -18, 18 -14, 18 -10 M 38 -26 C 33 -30, 28 -26, 28 -22 M 40 -40 C 35 -42, 31 -39, 31 -36"
                      stroke="#9333ea" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.85"/>
                <!-- 中央暗金紫晶额饰王冠结 -->
                <path d="M -14 4 L 0 -10 L 14 4 L 0 8 Z" fill="#4c1d95" stroke="#222" stroke-width="2.2" stroke-linejoin="round"/>
                <polygon points="0,-6 4,0 0,5 -4,0" fill="#4ade80" stroke="#222" stroke-width="1.2"/>
                <!-- 右侧斜插的华丽黑金翡翠魔珠权杖 -->
                <g transform="translate(38, -22) rotate(18)">
                    <line x1="0" y1="26" x2="0" y2="-10" stroke="#181020" stroke-width="5.2" stroke-linecap="round"/>
                    <line x1="0" y1="26" x2="0" y2="-10" stroke="#ca8a04" stroke-width="2.2" stroke-linecap="round"/>
                    <!-- 金色爪托 -->
                    <path d="M -8 -10 C -9 -18, 9 -18, 8 -10" stroke="#facc15" stroke-width="2.8" fill="none"/>
                    <!-- 幽绿璀璨魔珠 -->
                    <circle cx="0" cy="-19" r="12" fill="#22c55e" opacity="0.35"/>
                    <circle cx="0" cy="-19" r="7.5" fill="#4ade80" stroke="#222" stroke-width="2.2"/>
                    <circle cx="-2.2" cy="-21.2" r="2.2" fill="#ffffff"/>
                </g>
                <!-- 飘浮幽绿魔火火星 -->
                <circle cx="-32" cy="-54" r="2.2" fill="#4ade80"/>
                <circle cx="14" cy="-42" r="2" fill="#86efac"/>
            </g>
        `,
        // 🧞 阿拉丁神灯与云月 (射手座·星野魔毯：构图优雅平衡！左侧璀璨金新月 + 中央梦幻青烟 + 右侧华丽鎏金神灯)
        genie_lamp_moon: () => `
            <g class="topper-group genie-lamp-moon-topper">
                <!-- 左上方：清晰璀璨的金色新月 (不被任何云雾遮挡！) -->
                <g transform="translate(-44, -36) rotate(-12)">
                    <circle cx="0" cy="0" r="18" fill="#fef08a" opacity="0.25"/>
                    <path d="M 4 -14 A 14 14 0 1 0 12 10 A 11 11 0 1 1 4 -14 Z" fill="#fde047" stroke="#222" stroke-width="2.4" stroke-linejoin="round"/>
                    <path d="M 14 -6 L 16 -3 L 19 -1 L 16 1 L 14 4 L 12 1 L 9 -1 L 12 -3 Z" fill="#fef08a"/>
                </g>
                <!-- 壶嘴袅袅盘旋升起的梦幻青蓝精灵魔烟 -->
                <g transform="translate(-14, -22)">
                    <path d="M 6 8 C -2 4, -10 2, -12 -6 C -16 -12, -8 -20, 0 -18 C 4 -26, 16 -24, 18 -16 C 24 -14, 22 -4, 14 -2 C 10 0, 8 4, 6 8 Z"
                          fill="#bae6fd" fill-opacity="0.88" stroke="#0284c7" stroke-width="2" stroke-linejoin="round"/>
                    <circle cx="2" cy="-11" r="4" fill="#ffffff" opacity="0.85"/>
                    <circle cx="10" cy="-14" r="2.5" fill="#fef08a"/>
                    <circle cx="-4" cy="-8" r="2" fill="#ffffff"/>
                </g>
                <!-- 居中偏右：华丽纯金阿拉丁神灯 (稳稳坐落夜幕星云之上) -->
                <g transform="translate(18, -4)">
                    <!-- 神灯底座 -->
                    <ellipse cx="0" cy="6" rx="16" ry="4.5" fill="#b45309" stroke="#222" stroke-width="2.4"/>
                    <path d="M -8 4 L -5 -1 L 5 -1 L 8 4 Z" fill="#eab308" stroke="#222" stroke-width="2"/>
                    <!-- 优雅提手金环 -->
                    <path d="M 16 -6 C 32 -12, 32 4, 14 2" stroke="#222" stroke-width="6.5" stroke-linecap="round" fill="none"/>
                    <path d="M 16 -6 C 32 -12, 32 4, 14 2" stroke="#facc15" stroke-width="3" stroke-linecap="round" fill="none"/>
                    <!-- 细长上翘流线壶嘴 -->
                    <path d="M -16 -4 C -28 -5, -38 -14, -35 -21 L -29 -19 C -31 -14, -24 -10, -14 -9 Z"
                          fill="#facc15" stroke="#222" stroke-width="2.4" stroke-linejoin="round"/>
                    <!-- 饱满灯腹 -->
                    <path d="M -19 -4 C -24 -12, -14 -19, 0 -19 C 14 -19, 24 -12, 19 -4 C 16 2, -16 2, -19 -4 Z"
                          fill="#facc15" stroke="#222" stroke-width="2.6" stroke-linejoin="round"/>
                    <!-- 灯腹雕花高光与小宝石 -->
                    <path d="M -11 -11 Q 0 -15 11 -11" stroke="#fef9c3" stroke-width="2.4" stroke-linecap="round" fill="none"/>
                    <circle cx="0" cy="-7" r="2.5" fill="#ef4444" stroke="#222" stroke-width="1.2"/>
                    <!-- 壶盖顶珠 -->
                    <path d="M -7 -19 Q 0 -25 7 -19 Z" fill="#eab308" stroke="#222" stroke-width="2"/>
                    <circle cx="0" cy="-24" r="2.8" fill="#fde047" stroke="#222" stroke-width="1.6"/>
                </g>
            </g>
        `,
        // ❄️ 北山冰冕大晶簇 (摩羯座·北山冰冕：对称七棱立体高透大冰晶王冠簇 + 纯手绘矢量六角冰晶雪花，告别系统 emoji！)
        ice_spire_crown: () => `
            <g class="topper-group ice-spire-crown-topper">
                <!-- 底部清澈冰蓝光环 -->
                <ellipse cx="0" cy="4" rx="52" ry="9" fill="#38bdf8" opacity="0.28"/>
                <!-- 外侧小冰晶柱 (左右对称) -->
                <polygon points="-48,4 -42,-20 -34,-14 -38,4" fill="#7dd3fc" stroke="#222" stroke-width="2.2" stroke-linejoin="round"/>
                <polygon points="48,4 42,-20 34,-14 38,4" fill="#7dd3fc" stroke="#222" stroke-width="2.2" stroke-linejoin="round"/>
                <!-- 次层中冰晶峰 (多面高透切面) -->
                <polygon points="-34,4 -26,-36 -14,-24 -18,4" fill="#bae6fd" stroke="#222" stroke-width="2.5" stroke-linejoin="round"/>
                <polygon points="-26,-36 -24,4 -18,4 -14,-24" fill="#e0f2fe"/>
                <polygon points="34,4 26,-36 14,-24 18,4" fill="#bae6fd" stroke="#222" stroke-width="2.5" stroke-linejoin="round"/>
                <polygon points="26,-36 24,4 18,4 14,-24" fill="#ffffff" opacity="0.8"/>
                <!-- 中央最高女王主冰冕尖峰 -->
                <polygon points="-16,4 0,-54 16,4" fill="#e0f2fe" stroke="#222" stroke-width="3" stroke-linejoin="round"/>
                <polygon points="-16,4 0,-54 0,4" fill="#ffffff" opacity="0.92"/>
                <polygon points="0,-54 16,4 0,4" fill="#7dd3fc" opacity="0.72"/>
                <line x1="0" y1="-52" x2="0" y2="4" stroke="#0284c7" stroke-width="1.6" opacity="0.65"/>
                <!-- 冠底碎冰晶镶边 -->
                <polygon points="-12,4 0,-12 12,4" fill="#38bdf8" stroke="#222" stroke-width="2" stroke-linejoin="round"/>
                <polygon points="-5,4 0,-6 5,4" fill="#ffffff"/>
                <!-- 纯手绘矢量六角雪花 (彻底替代系统字体❄) -->
                <g transform="translate(-48, -32) scale(0.85)" stroke="#38bdf8" stroke-width="2" stroke-linecap="round">
                    <line x1="0" y1="-8" x2="0" y2="8"/><line x1="-7" y1="-4" x2="7" y2="4"/><line x1="-7" y1="4" x2="7" y2="-4"/>
                    <circle cx="0" cy="0" r="2" fill="#ffffff" stroke="none"/>
                </g>
                <g transform="translate(48, -32) scale(0.85)" stroke="#38bdf8" stroke-width="2" stroke-linecap="round">
                    <line x1="0" y1="-8" x2="0" y2="8"/><line x1="-7" y1="-4" x2="7" y2="4"/><line x1="-7" y1="4" x2="7" y2="-4"/>
                    <circle cx="0" cy="0" r="2" fill="#ffffff" stroke="none"/>
                </g>
                <path d="M 0 -62 L 2 -58 L 6 -56 L 2 -54 L 0 -50 L -2 -54 L -6 -56 L -2 -58 Z" fill="#ffffff"/>
            </g>
        `,
        // 🌊 翻滚海浪与寻航帆船 (水瓶座·倒悬碧海：大气磅礴翻卷碧浪 + 莫阿娜红螺旋帆独木舟 + 娇艳热带红扶桑花，稳坐海盐冰盖！)
        wave_and_canoe: () => `
            <g class="topper-group wave-canoe-topper">
                <!-- 左侧：饱满翻滚的碧蓝白沫巨浪 -->
                <g transform="translate(-14, 2)">
                    <path d="M -46 4 C -54 -14, -40 -34, -18 -36 C 0 -38, 12 -22, 0 -14 C -8 -10, -14 -16, -8 -22 C -18 -24, -26 -14, -22 4 Z"
                          fill="#0ea5e9" stroke="#222" stroke-width="2.8" stroke-linejoin="round"/>
                    <path d="M -38 2 C -42 -12, -30 -26, -14 -28 C -2 -28, 4 -20, -2 -16" stroke="#7dd3fc" stroke-width="3" stroke-linecap="round" fill="none"/>
                    <!-- 翻涌雪白浪花泡沫团 -->
                    <circle cx="-18" cy="-35" r="6" fill="#ffffff" stroke="#222" stroke-width="2"/>
                    <circle cx="-7" cy="-31" r="5" fill="#ffffff" stroke="#222" stroke-width="2"/>
                    <circle cx="-29" cy="-30" r="4.8" fill="#ffffff" stroke="#222" stroke-width="1.8"/>
                    <circle cx="1" cy="-21" r="4" fill="#ffffff" stroke="#222" stroke-width="1.8"/>
                </g>
                <!-- 右侧：破浪前行的莫阿娜寻航独木帆船 -->
                <g transform="translate(24, -4) rotate(-5)">
                    <!-- 船尾溅起的白浪 -->
                    <path d="M -22 6 Q 0 12 24 6" stroke="#e0f2fe" stroke-width="4" stroke-linecap="round" fill="none"/>
                    <!-- 独木舟桅杆与风帆 (醒目饱满的草织风帆+红色塔菲缇螺旋) -->
                    <line x1="-2" y1="2" x2="-2" y2="-38" stroke="#451a03" stroke-width="3.2" stroke-linecap="round"/>
                    <path d="M -2 -36 C 14 -28, 22 -14, 22 -4 L -2 -6 Z" fill="#fef3c7" stroke="#222" stroke-width="2.4" stroke-linejoin="round"/>
                    <!-- 红色螺旋图腾 -->
                    <path d="M 8 -18 C 5 -22, 12 -24, 14 -19 C 16 -14, 9 -11, 6 -15 C 4 -17, 7 -19, 9 -17"
                          stroke="#dc2626" stroke-width="2.2" stroke-linecap="round" fill="none"/>
                    <!-- 帆顶飘带 -->
                    <path d="M -2 -38 Q 6 -42 12 -38" stroke="#ef4444" stroke-width="2.4" stroke-linecap="round" fill="none"/>
                    <!-- 深棕木舟船体 -->
                    <path d="M -22 0 Q 0 10 24 -2 L 19 6 Q 0 12 -18 5 Z" fill="#92400e" stroke="#222" stroke-width="2.4" stroke-linejoin="round"/>
                </g>
                <!-- 前方点缀：盛开的热带红扶桑花 (配嫩绿叶片) -->
                <g transform="translate(-8, -2)">
                    <path d="M -12 4 C -20 0, -20 -8, -10 -6 Z" fill="#22c55e" stroke="#222" stroke-width="1.6"/>
                    <path d="M 12 4 C 20 0, 20 -8, 10 -6 Z" fill="#22c55e" stroke="#222" stroke-width="1.6"/>
                    ${[0, 72, 144, 216, 288].map(deg => `
                        <circle cx="${(7.5 * Math.cos(deg * Math.PI / 180)).toFixed(1)}" cy="${(7.5 * Math.sin(deg * Math.PI / 180)).toFixed(1)}" r="5.2" fill="#ef4444" stroke="#222" stroke-width="1.8"/>
                    `).join("")}
                    <circle cx="0" cy="0" r="3.4" fill="#fde047" stroke="#222" stroke-width="1.4"/>
                    <line x1="0" y1="0" x2="2" y2="-6" stroke="#fef08a" stroke-width="1.8" stroke-linecap="round"/>
                    <circle cx="2.5" cy="-6.5" r="1.6" fill="#fde047"/>
                </g>
            </g>
        `,
        // 🏮 金发长辫与飞天天灯 (双鱼座·星灯绮梦：饱满立体的鱼骨编织金发辫+五瓣鲜花环绕雪顶 + 5盏璀璨光晕升空天灯！)
        rapunzel_hair_lanterns: () => `
            <g class="topper-group rapunzel-lanterns-topper">
                <!-- 冉冉升空的 5 盏温暖孔明灯 (带柔和光晕与太阳徽记，错落高飞) -->
                <!-- 天灯 1：主灯 (中偏左最高) -->
                <g transform="translate(-14, -42) scale(0.95)">
                    <circle cx="0" cy="0" r="17" fill="#fde047" opacity="0.32"/>
                    <path d="M -9 -12 Q 0 -15 9 -12 L 7 10 Q 0 12 -7 10 Z" fill="#fef08a" stroke="#222" stroke-width="2.2" stroke-linejoin="round"/>
                    <circle cx="0" cy="1" r="5" fill="#f59e0b" opacity="0.88"/>
                    <circle cx="0" cy="2" r="2.4" fill="#ffffff"/>
                    <line x1="-7" y1="10" x2="7" y2="10" stroke="#b45309" stroke-width="1.8"/>
                </g>
                <!-- 天灯 2：右上高灯 -->
                <g transform="translate(26, -46) scale(0.82)">
                    <circle cx="0" cy="0" r="16" fill="#fde047" opacity="0.3"/>
                    <path d="M -9 -12 Q 0 -15 9 -12 L 7 10 Q 0 12 -7 10 Z" fill="#fef08a" stroke="#222" stroke-width="2.2" stroke-linejoin="round"/>
                    <circle cx="0" cy="1" r="5" fill="#f59e0b" opacity="0.85"/>
                    <circle cx="0" cy="2" r="2.2" fill="#ffffff"/>
                </g>
                <!-- 天灯 3：左侧低飞灯 -->
                <g transform="translate(-44, -26) scale(0.7)">
                    <circle cx="0" cy="0" r="14" fill="#fde047" opacity="0.28"/>
                    <path d="M -9 -12 Q 0 -15 9 -12 L 7 10 Q 0 12 -7 10 Z" fill="#fde047" stroke="#222" stroke-width="2.3" stroke-linejoin="round"/>
                    <circle cx="0" cy="1" r="4.5" fill="#ea580c"/>
                </g>
                <!-- 天灯 4：右侧中灯 -->
                <g transform="translate(46, -24) scale(0.68)">
                    <circle cx="0" cy="0" r="14" fill="#fde047" opacity="0.28"/>
                    <path d="M -9 -12 Q 0 -15 9 -12 L 7 10 Q 0 12 -7 10 Z" fill="#fde047" stroke="#222" stroke-width="2.3" stroke-linejoin="round"/>
                    <circle cx="0" cy="1" r="4.5" fill="#ea580c"/>
                </g>
                <!-- 天灯 5：中央迷你远景天灯 -->
                <g transform="translate(6, -28) scale(0.56)">
                    <path d="M -9 -12 Q 0 -15 9 -12 L 7 10 Q 0 12 -7 10 Z" fill="#fef08a" stroke="#222" stroke-width="2.6" stroke-linejoin="round"/>
                    <circle cx="0" cy="1" r="4.5" fill="#f59e0b"/>
                </g>
                <!-- 环绕雪顶前沿的饱满立体金色编织长发辫 (一节节编织花结，绝不再是细折线) -->
                <g transform="translate(0, 6)">
                    <!-- 编织发节 1~6 -->
                    <ellipse cx="-48" cy="2" rx="12" ry="7" transform="rotate(-16 -48 2)" fill="#facc15" stroke="#222" stroke-width="2.5"/>
                    <ellipse cx="-30" cy="-1" rx="13" ry="7.5" transform="rotate(14 -30 -1)" fill="#fde047" stroke="#222" stroke-width="2.5"/>
                    <ellipse cx="-10" cy="1" rx="13" ry="7.5" transform="rotate(-12 -10 1)" fill="#facc15" stroke="#222" stroke-width="2.5"/>
                    <ellipse cx="10" cy="1" rx="13" ry="7.5" transform="rotate(12 10 1)" fill="#fde047" stroke="#222" stroke-width="2.5"/>
                    <ellipse cx="30" cy="-1" rx="13" ry="7.5" transform="rotate(-14 30 -1)" fill="#facc15" stroke="#222" stroke-width="2.5"/>
                    <ellipse cx="48" cy="2" rx="12" ry="7" transform="rotate(16 48 2)" fill="#fde047" stroke="#222" stroke-width="2.5"/>
                    <!-- 金属发丝光泽纹 -->
                    <path d="M -52 1 Q -46 -2 -42 2 M -34 -2 Q -28 -5 -24 -1 M -14 0 Q -8 -3 -4 1 M 6 0 Q 12 -3 16 1 M 26 -2 Q 32 -5 36 -1 M 44 1 Q 50 -2 54 2"
                          stroke="#fef9c3" stroke-width="1.8" stroke-linecap="round" fill="none"/>
                    <!-- 缀满发辫的娇俏小花朵 (粉、紫、白) -->
                    <g transform="translate(-38, -2)">
                        <circle cx="-3" cy="-2" r="2.8" fill="#f472b6" stroke="#222" stroke-width="1.2"/>
                        <circle cx="3" cy="-2" r="2.8" fill="#f472b6" stroke="#222" stroke-width="1.2"/>
                        <circle cx="0" cy="3" r="2.8" fill="#f472b6" stroke="#222" stroke-width="1.2"/>
                        <circle cx="0" cy="0" r="2" fill="#fef08a"/>
                    </g>
                    <g transform="translate(-18, 3)">
                        <circle cx="-2.6" cy="-2" r="2.5" fill="#ffffff" stroke="#222" stroke-width="1.2"/>
                        <circle cx="2.6" cy="-2" r="2.5" fill="#ffffff" stroke="#222" stroke-width="1.2"/>
                        <circle cx="0" cy="2.6" r="2.5" fill="#ffffff" stroke="#222" stroke-width="1.2"/>
                        <circle cx="0" cy="0" r="1.8" fill="#facc15"/>
                    </g>
                    <g transform="translate(2, -1)">
                        <circle cx="-3" cy="-2" r="2.8" fill="#c084fc" stroke="#222" stroke-width="1.2"/>
                        <circle cx="3" cy="-2" r="2.8" fill="#c084fc" stroke="#222" stroke-width="1.2"/>
                        <circle cx="0" cy="3" r="2.8" fill="#c084fc" stroke="#222" stroke-width="1.2"/>
                        <circle cx="0" cy="0" r="2" fill="#fef08a"/>
                    </g>
                    <g transform="translate(22, 3)">
                        <circle cx="-2.6" cy="-2" r="2.5" fill="#fb7185" stroke="#222" stroke-width="1.2"/>
                        <circle cx="2.6" cy="-2" r="2.5" fill="#fb7185" stroke="#222" stroke-width="1.2"/>
                        <circle cx="0" cy="2.6" r="2.5" fill="#fb7185" stroke="#222" stroke-width="1.2"/>
                        <circle cx="0" cy="0" r="1.8" fill="#fef08a"/>
                    </g>
                    <g transform="translate(40, -1)">
                        <circle cx="-2.6" cy="-2" r="2.5" fill="#ffffff" stroke="#222" stroke-width="1.2"/>
                        <circle cx="2.6" cy="-2" r="2.5" fill="#ffffff" stroke="#222" stroke-width="1.2"/>
                        <circle cx="0" cy="2.6" r="2.5" fill="#ffffff" stroke="#222" stroke-width="1.2"/>
                        <circle cx="0" cy="0" r="1.8" fill="#facc15"/>
                    </g>
                </g>
                <!-- 梦幻星点 -->
                <circle cx="-28" cy="-54" r="2" fill="#fef08a"/>
                <circle cx="8" cy="-58" r="2.2" fill="#ffffff"/>
            </g>
        `
    }
};

window.SVG_ASSETS = SVG_ASSETS;
