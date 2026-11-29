import { addDays, eachSlot, inDateRange, toHm, toMin, weekdayOf } from './time.js';

/**
 * 根据周模板生成日期区间内的排班。幂等：调用方按 (doctor_id, date, period) 去重。
 */
export function generateShifts(template, from, to) {
  if (!template || template.status !== 'active') return [];
  const out = [];
  let date = from;
  while (date <= to) {
    if (
      inDateRange(date, template.effective_from, template.effective_to) &&
      weekdayOf(date) === Number(template.weekday)
    ) {
      out.push({
        doctorId: template.doctor_id,
        storeId: template.store_id,
        date,
        period: template.period,
        startTime: template.start_time,
        endTime: template.end_time,
        templateId: template.id,
      });
    }
    date = addDays(date, 1);
  }
  return out;
}

/**
 * 切分一个班次的可约时段。
 * @param {{date:string,startTime:string,endTime:string,slotMinutes:number,bookedTimes?:string[],nowDate:string,nowTime:string}} input
 */
export function buildSlots({ date, startTime, endTime, slotMinutes = 30, bookedTimes = [], nowDate, nowTime }) {
  const booked = new Set(bookedTimes);
  return eachSlot(startTime, endTime, slotMinutes).map((start) => {
    const end = toHm(toMin(start) + slotMinutes);
    let status = 'available';
    if (booked.has(start)) status = 'booked';
    else if (date < nowDate) status = 'past';
    else if (date === nowDate && toMin(start) <= toMin(nowTime)) status = 'past';
    return { startTime: start, endTime: end, status };
  });
}

export function isSlotBookable(slot) {
  return slot && slot.status === 'available';
}

export function slotTimesOf(shift, slotMinutes = 30) {
  return eachSlot(shift.start_time, shift.end_time, slotMinutes);
}

export function shiftCoversTime(shift, time) {
  return toMin(shift.start_time) <= toMin(time) && toMin(time) < toMin(shift.end_time);
}
