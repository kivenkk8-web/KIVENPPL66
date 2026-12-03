/**
 * 雙向/單向行事曆同步腳本（支援新增、更新、刪除）
 * 建議先做「單向主同步」或「雙向同步」前先測試確認時區與權限
 */

const CONFIG = {
  // 你的來源行事曆 ID（主行事曆可用 'primary'，或填入特定次行事曆 ID）
  SOURCE_CALENDAR_ID: 'primary',

  // 老婆行事曆或共用目標行事曆的 ID（需先在 Google 行事曆共用並取得 Calendar ID）
  TARGET_CALENDAR_ID: '填入_老婆或共用行事曆_ID@group.calendar.google.com',

  // 每次同步往回抓幾天、往後抓幾天
  DAYS_BACK: 7,
  DAYS_FORWARD: 90,

  // 同步標記，用來追蹤是由本腳本同步過去的事件，避免重複建立或誤刪手動事件
  SYNC_TAG_KEY: 'syncedFromSourceId'
};

/**
 * 主執行函式：將來源行事曆的行程同步到目標行事曆
 */
function syncCalendars() {
  const sourceCal = CalendarApp.getCalendarById(CONFIG.SOURCE_CALENDAR_ID);
  const targetCal = CalendarApp.getCalendarById(CONFIG.TARGET_CALENDAR_ID);

  if (!sourceCal || !targetCal) {
    throw new Error('找不到來源或目標行事曆，請檢查 CALENDAR_ID 與共用權限。');
  }

  const now = new Date();
  const startTime = new Date(now.getTime() - CONFIG.DAYS_BACK * 24 * 60 * 60 * 1000);
  const endTime = new Date(now.getTime() + CONFIG.DAYS_FORWARD * 24 * 60 * 60 * 1000);

  const sourceEvents = sourceCal.getEvents(startTime, endTime);
  const targetEvents = targetCal.getEvents(startTime, endTime);

  // 建立目標行事曆中「已同步事件」的對應表：key = 來源事件 ID, value = 目標事件物件
  const syncedTargetMap = new Map();
  for (const tEvent of targetEvents) {
    const srcId = tEvent.getTag(CONFIG.SYNC_TAG_KEY);
    if (srcId) {
      syncedTargetMap.set(srcId, tEvent);
    }
  }

  // 記錄目前來源區間內有效的事件 ID
  const activeSourceIds = new Set();

  // 1. 新增或更新事件
  for (const sEvent of sourceEvents) {
    const sId = sEvent.getId();
    activeSourceIds.add(sId);

    const existingTarget = syncedTargetMap.get(sId);

    if (!existingTarget) {
      createTargetEvent(targetCal, sEvent);
    } else {
      updateTargetEventIfChanged(existingTarget, sEvent);
    }
  }

  // 2. 刪除來源行事曆已移除或改期超出範圍的已同步事件
  for (const [srcId, tEvent] of syncedTargetMap.entries()) {
    if (!activeSourceIds.has(srcId)) {
      tEvent.deleteEvent();
    }
  }
}

/**
 * 在目標行事曆建立事件
 */
function createTargetEvent(targetCal, sEvent) {
  let createdEvent;

  if (sEvent.isAllDayEvent()) {
    createdEvent = targetCal.createAllDayEvent(
      sEvent.getTitle(),
      sEvent.getAllDayStartDate(),
      sEvent.getAllDayEndDate(),
      {
        description: buildSyncedDescription(sEvent),
        location: sEvent.getLocation() || ''
      }
    );
  } else {
    createdEvent = targetCal.createEvent(
      sEvent.getTitle(),
      sEvent.getStartTime(),
      sEvent.getEndTime(),
      {
        description: buildSyncedDescription(sEvent),
        location: sEvent.getLocation() || ''
      }
    );
  }

  createdEvent.setTag(CONFIG.SYNC_TAG_KEY, sEvent.getId());
  if (sEvent.getVisibility()) {
    createdEvent.setVisibility(sEvent.getVisibility());
  }
}

/**
 * 比對來源事件是否有變更，若有變更則更新目標事件
 */
function updateTargetEventIfChanged(tEvent, sEvent) {
  const newTitle = sEvent.getTitle();
  const newDesc = buildSyncedDescription(sEvent);
  const newLoc = sEvent.getLocation() || '';

  let timeChanged = false;
  if (sEvent.isAllDayEvent() !== tEvent.isAllDayEvent()) {
    timeChanged = true;
  } else if (sEvent.isAllDayEvent()) {
    timeChanged =
      sEvent.getAllDayStartDate().getTime() !== tEvent.getAllDayStartDate().getTime() ||
      sEvent.getAllDayEndDate().getTime() !== tEvent.getAllDayEndDate().getTime();
  } else {
    timeChanged =
      sEvent.getStartTime().getTime() !== tEvent.getStartTime().getTime() ||
      sEvent.getEndTime().getTime() !== tEvent.getEndTime().getTime();
  }

  const infoChanged =
    tEvent.getTitle() !== newTitle ||
    tEvent.getDescription() !== newDesc ||
    (tEvent.getLocation() || '') !== newLoc;

  if (timeChanged) {
    // 若時間型態或起訖時間改變，直接重建最穩妥
    const parentCal = tEvent.getCalendar();
    tEvent.deleteEvent();
    createTargetEvent(parentCal, sEvent);
    return;
  }

  if (infoChanged) {
    tEvent.setTitle(newTitle);
    tEvent.setDescription(newDesc);
    tEvent.setLocation(newLoc);
  }
}

/**
 * 組合描述內容（保留原本備註）
 */
function buildSyncedDescription(sEvent) {
  const originalDesc = sEvent.getDescription() || '';
  return originalDesc;
}

/**
 * 建立每 15 分鐘自動執行一次的觸發條件（只需執行一次）
 */
function setupAutoSyncTrigger() {
  // 先清除舊的同名觸發條件，避免重複
  const triggers = ScriptApp.getProjectTriggers();
  for (const trigger of triggers) {
    if (trigger.getHandlerFunction() === 'syncCalendars') {
      ScriptApp.deleteTrigger(trigger);
    }
  }

  ScriptApp.newTrigger('syncCalendars')
    .timeBased()
    .everyMinutes(15)
    .create();
}