// Keep imported snapshots, fingerprints and replay records in their original
// format. Only translate the core's known messages at the point of display.
const messages: Record<string, string> = {
  // Execution history and live status
  '预占源货位和目标货位，防止重复分配': 'Pickup and destination slots reserved.',
  '开始任务，叉车空驶至源货位': 'Task started. The empty forklift is heading to the pickup slot.',
  '抵达源货位，升叉并伸入': 'At pickup. Raising and extending the forks.',
  '完成取货，释放源货位，托盘转为在途': 'Pallet picked up. The pickup slot is free and the pallet is in transit.',
  '收叉降至运输高度，开始载货行驶': 'Forks retracted and lowered. The loaded forklift is moving.',
  '抵达目标货位，升叉并放货': 'At destination. Raising the forks to place the pallet.',
  '完成放货，目标货位占用，解除在途状态': 'Pallet placed. The destination slot is now occupied.',
  '收叉结束，释放目标预占，任务完成': 'Forks retracted. Destination reservation released and task complete.',
  '全部任务完成，货位与叉车预占已释放': 'All tasks complete. Slot and forklift reservations released.',
  '回滚本批本地演练至执行前快照，保留原始执行事件': 'Restored the pre-run snapshot and retained the event history.',
  '已从最近事件检查点恢复，等待继续': 'Restored the latest checkpoint. Resume when ready.',
  '业务事件：设备已停用，等待设备恢复': 'Forklift offline. Waiting for it to return to service.',
  '空驶': 'Empty travel',
  '载货行驶': 'Loaded travel',
  '收叉 / 降叉': 'Retracting and lowering forks',
  '升叉 / 取货': 'Lifting and picking up',
  '升叉 / 放货': 'Lifting and placing',
  '收叉 / 完成': 'Retracting forks',
  '完成': 'Complete',

  // Execution checks
  '执行起始时间必须包含时区': 'Include a time zone in the run start time.',
  '执行编号无效': 'Invalid run ID.',
  '库存已经变化，请重新计算方案': 'Inventory changed. Recalculate the plan.',
  '设备或路网参数已经变化，请重新计算方案': 'Equipment or routing settings changed. Recalculate the plan.',
  '未知执行方案': 'Unknown plan.',
  '此方案不可执行': 'This plan cannot run.',
  '规划明细已被修改，请重新计算方案': 'Plan details changed. Recalculate the plan.',
  '取放时间不足以执行当前设备动作': 'Allow more time for the forklift to pick up and place the load.',
  '任务引用的托盘或货位不存在': 'The task refers to a missing pallet or slot.',
  '源托盘位置已变化': 'The pickup pallet has moved.',
  '源货位已禁用': 'The pickup slot is disabled.',
  '源货位被外侧托盘或禁用位置遮挡': 'A pallet or disabled slot blocks access to the pickup slot.',
  '源库存为空或已冻结': 'The pickup slot is empty or its stock is on hold.',
  '目标货位已禁用': 'The destination slot is disabled.',
  '目标货位容量已变化': 'The destination slot capacity changed.',
  '目标货位已被占用': 'The destination slot is already occupied.',
  '目标货位被外侧托盘或禁用位置遮挡': 'A pallet or disabled slot blocks access to the destination.',
  '目标货位尺寸不满足当前载荷': 'The load does not fit the destination slot.',
  '目标货位预占已失效': 'The destination reservation is no longer valid.',
  '在途载荷与当前任务不一致': 'The load in transit does not match the active task.',
  '仿真步长必须是有效非负数': 'The simulation step must be zero or greater.',
  '执行路径为空': 'The run has no route.',
  '业务仿真时间超出范围': 'Simulation time is out of range.',

  // Checkpoints and local storage
  '本地数据或执行检查点无法读取，已显示样例；原存储未覆盖。': 'Could not read the saved inventory or checkpoint. Showing sample data. Your saved data is unchanged.',
  '在途库存需随执行检查点恢复，不能作为静态库存导入': 'Restore in-transit stock from its run checkpoint.',
  '在途库存缺少检查点': 'In-transit stock requires a checkpoint.',
  '缺少执行检查点': 'Missing run checkpoint.',
  '执行检查点缺失': 'Missing run checkpoint.',
  '执行检查点版本或状态无效': 'Invalid checkpoint version or status.',
  '执行方案类型无效': 'Invalid plan type.',
  '执行检查点不完整': 'The run checkpoint is incomplete.',
  '业务时间轴检查点不完整': 'The timeline checkpoint is incomplete.',
  '业务时间轴与执行不一致': 'The timeline does not match the run.',
  '初始业务事件被修改': 'The original scenario events have changed.',
  '新增事件早于执行起点': 'New events must occur after the run starts.',
  '执行检查点时间越界': 'Checkpoint time is outside the run.',
  '执行检查点事件游标无效': 'The checkpoint points to an invalid event.',
  '执行检查点时间与事件不一致': 'The checkpoint time does not match its event.',
  '执行检查点与库存不一致，拒绝恢复': 'Restore failed. The checkpoint does not match the inventory.',
  '执行事件记录无效': 'Invalid run history.',
  '执行事件编号或内容无效': 'Invalid event number or details.',
  '执行事件时间无效': 'Invalid event time.',
  '执行事件设备不匹配': 'The equipment in the event does not match the run.',
  '执行事件对象不匹配': 'The pallet or slots in the event do not match the task.',
  '执行事件与可重建的业务过程不一致': 'The event history does not match the replayed run.',
  '业务队列完成状态与执行不一致': 'Completed tasks in the queue do not match the run.',
  '业务时钟与执行进度不一致': 'The simulation clock does not match run progress.',

  // Scenario input and planning
  '场景必须是 JSON 对象': 'The scenario must be a JSON object.',
  '场景版本、编号或仓库无效': 'Invalid scenario version, ID or warehouse.',
  '场景事件须为数组，最多 5000 条': 'Provide an array of up to 5,000 events.',
  '事件编号、时间、来源或序号无效': 'Invalid event ID, time, source or sequence number.',
  '任务编号、托盘或方向无效': 'Invalid task ID, pallet or direction.',
  '任务释放时间须与事件一致，优先级须为 0–100': 'Match the release time to the event and set a priority from 0 to 100.',
  '交期不能早于任务释放时间': 'The due date cannot precede the task release.',
  '目标暂存区无效': 'Invalid staging area.',
  '事件引用了未知或跨仓货位': 'The event refers to an unknown slot or a different warehouse.',
  '事件类型或设备无效': 'Invalid event type or equipment.',
  '同一来源的事件序号重复': 'Duplicate event sequence number for this source.',
  '缺少业务时间轴': 'Missing scenario timeline.',
  '业务时钟或已完成任务无效': 'Invalid simulation time or completed task list.',
  '新注入事件必须晚于当前仿真时间': 'Schedule new events after the current simulation time.',
  '没有足够的可分配目的位': 'Not enough destination slots.',
  '尺寸、方向或暂存区约束下没有可行的货位分配': 'No slots meet the size, direction and staging requirements.',
  '没有满足全部约束的货位分配': 'No slot assignment satisfies all constraints.',
  '无效的顺序成本矩阵': 'Invalid task sequencing costs.',
  '无效的作业前置约束': 'Invalid task dependencies.',
  '暂存巷道前置约束冲突，无法安排作业顺序': 'Conflicting staging lane dependencies prevent scheduling.',
  '存在在途任务，请先完成或回滚当前执行': 'A pallet is in transit. Finish or roll back the current run first.',
  '无效的设备工时参数': 'Invalid forklift timing settings.',
  '任务编号或托盘重复，不能重复安排同一托盘': 'Duplicate task ID or pallet. Schedule each pallet only once.',
  '路网返回无效成本': 'Invalid route distance or turn count.',
  '无效的取放工时': 'Invalid handling time.',
  '作业顺序会穿过已占用暂存位': 'This task sequence would cross an occupied staging slot.',
  '按需求顺序逐项分配后，无合法空位可用': 'No suitable slots remain when tasks are assigned in request order.',
  '基线作业前置约束冲突': 'The baseline plan has conflicting task dependencies.',
  '当前路网不支持跨仓搬运': 'The current routes only support moves within one warehouse.',
  '入库上架': 'Putaway',
  '出库集货': 'Retrieval',
  '货架': 'Rack',
  '货架位': 'Rack slot',
  '门前暂存区': 'Dock staging area',
  '暂存位': 'Staging slot',

  // Inventory imports, generated data and manual adjustments
  '不支持的生成器版本': 'Unsupported generator version.',
  '请选择生成范围': 'Select at least one warehouse.',
  '生成范围包含未知或重复仓库': 'The selection includes an unknown or duplicate warehouse.',
  'SKU 数量须为 1–100 的整数': 'Enter a whole number of SKUs from 1 to 100.',
  '未知存储分布方式': 'Unknown storage distribution.',
  '不支持的数据版本（需要 schemaVersion: 1 或 2）': 'Unsupported data version. Use schemaVersion 1 or 2.',
  '布局版本不匹配，不能将库存映射到当前货架': 'The inventory layout does not match the current racks.',
  '来源类型必须是 sample、generated 或 unverified': 'Source type must be sample, generated or unverified.',
  '每箱基本单位数必须是整数': 'Units per case must be a whole number.',
  '容器类型必须是 pallet 或 container': 'Handling unit type must be pallet or container.',
  '在途状态需要 schemaVersion: 2': 'In-transit inventory requires schemaVersion 2.',
  '同一设备不能同时携带多个托盘': 'A forklift can only carry one pallet at a time.',
  '在途任务源/目标位置无效': 'Invalid pickup or destination slot for an in-transit task.',
  '已落位容器不能同时处于在途状态': 'A stored handling unit cannot also be in transit.',
  '库存状态必须是 available 或 quarantine': 'Stock status must be available or quarantine.',
  '本地变更记录最多保留 100 条': 'Local history can contain up to 100 changes.',
  '未知变更类型': 'Unknown change type.',
  '托盘或容器不存在': 'Pallet or container not found.',
  '在途托盘必须通过执行任务放货': 'Finish the task to place this in-transit pallet.',
  '目标货位不存在': 'Destination slot not found.',
  '托盘已经位于该货位': 'The pallet is already in this slot.',
  '库存记录不存在': 'Stock record not found.',

  // Built-in data labels. Leave names from other imports intact.
  '仓储业务样例 01（非现场数据）': 'Sample inventory 01',
  '包装纸杯': 'Paper cups',
  '清洁用品': 'Cleaning supplies',
  '办公耗材': 'Office supplies',
  '样例货主 A': 'Sample owner A',
  '样例货主 B': 'Sample owner B',
  '生成测试货主': 'Simulated owner',
  '件': 'pcs',
  '盒': 'boxes',
  '布局配置 v1 · 米制建模，现场尺寸待核实': 'Layout v1 · Metric model. Verify dimensions on site.',
  '门前密集暂存 v3 · 每门 3 列 × 4 深，仓内侧存取，模型设计尺寸待现场核实': 'Dock staging v3 · 3 lanes, 4 pallets deep per door. Interior access. Verify dimensions on site.',
};

const fields: Record<string, string> = {
  '数据': 'Inventory', '生成参数': 'Generator settings', '随机种子': 'Seed', '快照时间': 'Snapshot time',
  'SKU 数量': 'SKU count', '来源名称': 'Source name', '来源更新时间': 'Source update time',
  '货品': 'Product', '容器': 'Handling unit', '库存': 'Stock record', '货品名称': 'Product name',
  '计量单位': 'Unit of measure', '每箱基本单位数': 'Units per case', '在途任务': 'In-transit task',
  '在途': 'Transit', '容器货位': 'Handling unit slot', '容器尺寸': 'Handling unit size',
  '载荷高度': 'Load height', '库存容器': 'Stock handling unit', '货主': 'Owner', '批次': 'Lot',
  '库存数量': 'Stock quantity', '库存更新时间': 'Stock update time', '变更时间': 'Change time', '变更': 'Change',
};

const templates: [RegExp, string][] = [
  [/^采用 (.+) 方案；快照 (.+)；预占单叉车及全部源\/目标货位$/, 'Started the $1 plan using snapshot $2. Reserved one forklift and all pickup and destination slots.'],
  [/^事件编号冲突：(.+)$/, 'Conflicting event ID $1.'],
  [/^任务重复释放：(.+)$/, 'Task $1 was already released.'],
  [/^精确排序每批最多 (\d+) 项作业$/, 'Exact sequencing supports up to $1 tasks per batch.'],
  [/^作业数量须为 (.+)$/, 'Task count must be $1.'],
  [/^请选择 (.+) 项作业$/, 'Select $1 tasks.'],
  [/^未知托盘：(.+)$/, 'Unknown pallet $1.'],
  [/^源货位 (.+) 不在可用的本仓范围$/, 'Pickup slot $1 is unavailable in this warehouse.'],
  [/^暂存货位 (.+) 被外侧货物或禁用位遮挡，需先安排清障作业$/, 'Clear the pallet or disabled slot blocking staging slot $1 first.'],
  [/^任务 (.+) 的收放方向与源位置不符$/, 'The direction of task $1 does not match its pickup slot.'],
  [/^托盘 (.+) 为空或含冻结库存$/, 'Pallet $1 is empty or contains stock on hold.'],
  [/^(.+) 仓没有可生成的货架位$/, 'Warehouse $1 has no rack slots for generated stock.'],
  [/^(.+) 仓没有可生成的暂存位$/, 'Warehouse $1 has no staging slots for generated stock.'],
  [/^未知货位：(.+)$/, 'Unknown slot $1.'],
  [/^容器 (.+) 超出货位尺寸$/, 'Handling unit $1 does not fit its slot.'],
  [/^货位 (.+) 超出容量，存在重复占位$/, 'Slot $1 is already occupied. Select an empty slot.'],
  [/^库存引用未知容器：(.+)$/, 'Stock refers to unknown handling unit $1.'],
  [/^未知 SKU：(.+)$/, 'Unknown SKU $1.'],
  [/^生成状态 · (.+)$/, 'Generated stock · $1'],
  [/^测试货品 (\d+)$/, 'Test product $1'],
  [/^(\d+) 仓 (\d+) 号门暂存区$/, 'Warehouse $1 · Door $2 staging'],
];

const validation = new Map([
  ['必须是对象', 'must be an object.'],
  ['不能为空或过长', 'must contain 1 to 240 characters.'],
  ['必须是有效的正数', 'must be a valid positive number.'],
  ['必须是有效的非负数', 'must be zero or greater.'],
  ['必须包含日期、时间与时区', 'must include a date, time and time zone.'],
  ['必须是数组，最多 50,000 条', 'must be an array of up to 50,000 records.'],
  ['不能超过 100%', 'cannot exceed 100%.'],
]);

function fieldName(label: string): string {
  if (Object.hasOwn(fields, label)) return fields[label];
  return label.replace(/^(在途|变更|容器|库存|货品)(?=[ .])/, key => fields[key]);
}

export function english(text: string): string {
  if (!/\p{Script=Han}/u.test(text)) return text;
  if (Object.hasOwn(messages, text)) return messages[text];
  if (Object.hasOwn(fields, text)) return fields[text];

  const slots = /^(货架|门前暂存区)空位不足：需要 (\d+)，初始可用 (\d+)。/.exec(text);
  if (slots) {
    const area = slots[1] === '货架' ? 'rack' : 'staging';
    return `Not enough empty ${area} slots. This batch needs ${slots[2]} and starts with ${slots[3]} available. Slots freed during the batch cannot be reused.`;
  }
  const stock = /^(.+) 仓只有 (\d+) 托可用于(入库上架|出库集货)，本次需要 (\d+) 托。/.exec(text);
  if (stock) {
    const direction = stock[3] === '入库上架' ? 'putaway' : 'retrieval';
    const count = stock[2] === '1' ? '1 eligible pallet' : `${stock[2]} eligible pallets`;
    return `Warehouse ${stock[1]} has ${count} for ${direction}. This batch needs ${stock[4]}. Empty, blocked and quarantined pallets are excluded.`;
  }
  const unit = /^SKU (.+) 的单位必须为 (.+)$/.exec(text);
  if (unit) return `Use ${english(unit[2])} for SKU ${unit[1]}.`;
  const duplicate = /^(货品|容器|库存) 编号重复：(.+)$/.exec(text);
  if (duplicate) return `Duplicate ${fieldName(duplicate[1]).toLowerCase()} ID ${duplicate[2]}.`;

  for (const [pattern, replacement] of templates) {
    if (pattern.test(text)) return text.replace(pattern, replacement);
  }
  for (const [suffix, rule] of validation) {
    if (text.endsWith(` ${suffix}`)) return `${fieldName(text.slice(0, -suffix.length - 1))} ${rule}`;
  }
  return text;
}
