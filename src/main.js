import './style.css'
import { TripManager } from './tripManager'

const tripManager = new TripManager()

// State for editing
let editingMemberId = null
let editingExpenseGroupId = null

// DOM Elements
const setupSection = document.getElementById('setup-section')
const mainSection = document.getElementById('main-section')
const tripNameInput = document.getElementById('trip-name-input')
const createTripBtn = document.getElementById('create-trip-btn')
const backToHomeBtn = document.getElementById('back-to-home')
const displayTripName = document.getElementById('display-trip-name')
const memberList = document.getElementById('member-list')
const expenseGroupList = document.getElementById('expense-group-list')
const settlementList = document.getElementById('settlement-list')
const totalSpent = document.getElementById('total-spent')
const perPerson = document.getElementById('per-person')
const memberCount = document.getElementById('member-count')
const tripListContainer = document.getElementById('trip-list-container')
const homeTripList = document.getElementById('home-trip-list')

// Member Form
const addMemberBtn = document.getElementById('add-member-btn')
const addMemberForm = document.getElementById('add-member-form')
const memberFormTitle = document.getElementById('member-form-title')
const memberNameInput = document.getElementById('member-name-input')
const confirmAddMember = document.getElementById('confirm-add-member')
const cancelAddMember = document.getElementById('cancel-add-member')

// Expense Group Form
const addExpenseGroupBtn = document.getElementById('add-expense-group-btn')
const addExpenseGroupForm = document.getElementById('add-expense-group-form')
const expenseFormTitle = document.getElementById('expense-form-title')
const groupNameInput = document.getElementById('group-name-input')
const groupPayerSelect = document.getElementById('group-payer-select')
const expenseItemsContainer = document.getElementById('expense-items-container')
const addItemRowBtn = document.getElementById('add-item-row-btn')
const confirmAddGroup = document.getElementById('confirm-add-group')
const cancelAddGroup = document.getElementById('cancel-add-group')

const syncBtn = document.getElementById('sync-btn')

// Utility: Apply currency formatting to an input
function applyCurrencyFormat(input) {
  input.oninput = (e) => {
    let val = e.target.value.replace(/[^0-9]/g, '')
    e.target.value = val ? new Intl.NumberFormat('vi-VN').format(parseInt(val)) : ''
  }
}

// Initialize App
async function init() {
  const urlParams = new URLSearchParams(window.location.search)
  const tripId = urlParams.get('tripId')

  if (tripId) {
    try {
      await tripManager.loadTrip(tripId)
      showMainApp()
    } catch (err) {
      console.error('Failed to load trip:', err)
      alert('Không tìm thấy chuyến đi này.')
      showHome()
    }
  } else {
    showHome()
  }
}

async function showHome() {
  setupSection.classList.remove('hidden')
  mainSection.classList.add('hidden')
  try {
    const trips = await tripManager.getAllTrips()
    if (trips && trips.length > 0) {
      tripListContainer.classList.remove('hidden')
      homeTripList.innerHTML = trips.map(t => `
        <div class="list-item" style="cursor: pointer;" onclick="window.location.href='?tripId=${t.id}'">
          <div>
            <strong>${t.name}</strong>
            <div style="font-size: 0.75rem; color: var(--text-dim);">Tạo ngày: ${new Date(t.created_at).toLocaleDateString('vi-VN')}</div>
          </div>
          <span style="color: var(--primary);">Xem ➜</span>
        </div>
      `).join('')
    } else {
      tripListContainer.classList.add('hidden')
    }
  } catch (err) {}
}

function showMainApp() {
  setupSection.classList.add('hidden')
  mainSection.classList.remove('hidden')
  displayTripName.textContent = tripManager.tripName
  updateUI()
}

function updateUI() {
  const { total, perPerson: pPer, settlements } = tripManager.calculateSplits()
  totalSpent.textContent = new Intl.NumberFormat('vi-VN').format(total) + 'đ'
  perPerson.textContent = new Intl.NumberFormat('vi-VN').format(Math.round(pPer)) + 'đ'
  memberCount.textContent = tripManager.members.length

  // Render Members
  memberList.innerHTML = tripManager.members.map(m => `
    <div class="list-item">
      <span>${m.name}</span>
      <div class="action-btn-group">
        <button class="icon-btn edit" data-type="member" data-id="${m.id}" data-name="${m.name}" title="Sửa tên">✏️</button>
        <button class="icon-btn delete" data-type="member" data-id="${m.id}" title="Xóa">🗑️</button>
      </div>
    </div>
  `).join('')

  // Update Payer Select
  groupPayerSelect.innerHTML = '<option value="">Ai trả tiền?</option>' + 
    tripManager.members.map(m => `<option value="${m.id}">${m.name}</option>`).join('')

  // Render Expense Groups
  expenseGroupList.innerHTML = tripManager.expenses.length === 0 ? '<p style="color: var(--text-dim);">Chưa có nhóm chi nào.</p>' : 
    tripManager.expenses.map(g => {
      const payer = tripManager.members.find(m => m.id === g.payer_id)
      return `
        <div class="list-item" style="flex-direction: column; align-items: flex-start;">
          <div class="group-header">
            <div>
              <strong>${g.name}</strong>
              <div class="expense-meta">Người chi: ${payer ? payer.name : 'Ẩn danh'}</div>
            </div>
            <div style="text-align: right;">
              <strong style="display: block;">${new Intl.NumberFormat('vi-VN').format(g.total_amount)}đ</strong>
              <div class="action-btn-group" style="margin-top: 0.5rem; justify-content: flex-end;">
                <button class="icon-btn edit" data-type="expense" data-id="${g.id}" title="Sửa">✏️</button>
                <button class="icon-btn delete" data-type="expense" data-id="${g.id}" title="Xóa">🗑️</button>
              </div>
            </div>
          </div>
          <div class="group-details">
            ${g.items.map(item => `<div>• ${item.description}: ${new Intl.NumberFormat('vi-VN').format(item.amount)}đ</div>`).join('')}
          </div>
        </div>
      `
    }).join('')

  // Settlements
  settlementList.innerHTML = settlements.length === 0 ? '<p style="color: var(--text-dim);">Chưa có quyết toán.</p>' : 
    settlements.map(s => `
      <div class="list-item settlement-card" style="border-left-color: var(--success);">
        <span><strong>${s.from}</strong> chuyển cho <strong>${s.to}</strong></span>
        <strong>${new Intl.NumberFormat('vi-VN').format(s.amount)}đ</strong>
      </div>
    `).join('')

  attachActionListeners()
}

function attachActionListeners() {
  document.querySelectorAll('.icon-btn.delete').forEach(btn => {
    btn.onclick = async () => {
      const id = btn.dataset.id
      const type = btn.dataset.type
      if (confirm(`Bạn có chắc muốn xóa ${type === 'expense' ? 'nhóm chi' : 'thành viên'} này?`)) {
        try {
          if (type === 'expense') await tripManager.deleteExpenseGroup(id)
          else await tripManager.deleteMember(id)
          updateUI()
        } catch (err) { alert('Lỗi khi xóa') }
      }
    }
  })

  document.querySelectorAll('.icon-btn.edit').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.id
      const type = btn.dataset.type
      
      if (type === 'member') {
        editingMemberId = id
        memberFormTitle.textContent = 'Sửa tên thành viên'
        memberNameInput.value = btn.dataset.name
        addMemberForm.classList.remove('hidden')
        memberNameInput.focus()
      } else {
        const group = tripManager.expenses.find(e => e.id === id)
        if (group) {
          editingExpenseGroupId = id
          expenseFormTitle.textContent = 'Sửa nhóm chi'
          groupNameInput.value = group.name
          groupPayerSelect.value = group.payer_id
          
          expenseItemsContainer.innerHTML = ''
          group.items.forEach(item => {
            const row = createItemRow(item.description, item.amount)
            expenseItemsContainer.appendChild(row)
          })
          
          addExpenseGroupForm.classList.remove('hidden')
        }
      }
    }
  })
}

function createItemRow(desc = '', amount = '') {
  const row = document.createElement('div')
  row.className = 'item-row'
  row.innerHTML = `
    <input type="text" class="item-desc" placeholder="Nội dung lẻ" value="${desc}" />
    <input type="text" class="item-amount" placeholder="Tiền" value="${amount ? new Intl.NumberFormat('vi-VN').format(amount) : ''}" />
    <button class="icon-btn delete-row" style="padding: 0.2rem 0.5rem;">✕</button>
  `
  applyCurrencyFormat(row.querySelector('.item-amount'))
  row.querySelector('.delete-row').onclick = () => row.remove()
  return row
}

// Event Listeners
addItemRowBtn.onclick = () => {
  expenseItemsContainer.appendChild(createItemRow())
}

createTripBtn.onclick = async () => {
  const name = tripNameInput.value.trim()
  if (!name) return alert('Nhập tên chuyến đi')
  try {
    const trip = await tripManager.createTrip(name)
    window.location.href = '?tripId=' + trip.id
  } catch (err) { alert('Lỗi tạo chuyến đi') }
}

backToHomeBtn.onclick = () => window.location.href = window.location.pathname

addMemberBtn.onclick = () => {
  editingMemberId = null
  memberFormTitle.textContent = 'Thành viên mới'
  memberNameInput.value = ''
  addMemberForm.classList.toggle('hidden')
  memberNameInput.focus()
}

cancelAddMember.onclick = () => {
  addMemberForm.classList.add('hidden')
  editingMemberId = null
}

confirmAddMember.onclick = async () => {
  const name = memberNameInput.value.trim()
  if (!name) return
  try {
    if (editingMemberId) {
      await tripManager.updateMember(editingMemberId, name)
    } else {
      await tripManager.addMember(name)
    }
    memberNameInput.value = ''
    addMemberForm.classList.add('hidden')
    editingMemberId = null
    updateUI()
  } catch (err) { alert('Lỗi khi lưu thành viên') }
}

addExpenseGroupBtn.onclick = () => {
  editingExpenseGroupId = null
  expenseFormTitle.textContent = 'Nhóm chi mới'
  groupNameInput.value = ''
  groupPayerSelect.value = ''
  expenseItemsContainer.innerHTML = ''
  expenseItemsContainer.appendChild(createItemRow())
  addExpenseGroupForm.classList.toggle('hidden')
}

cancelAddGroup.onclick = () => {
  addExpenseGroupForm.classList.add('hidden')
  editingExpenseGroupId = null
}

confirmAddGroup.onclick = async () => {
  const gName = groupNameInput.value.trim()
  const payerId = groupPayerSelect.value
  if (!gName || !payerId) return alert('Nhập tên nhóm và chọn người trả')

  const items = []
  document.querySelectorAll('.item-row').forEach(row => {
    const desc = row.querySelector('.item-desc').value.trim()
    const amountVal = row.querySelector('.item-amount').value.replace(/\./g, '')
    const amount = parseInt(amountVal)
    if (desc && !isNaN(amount)) items.push({ description: desc, amount })
  })

  if (items.length === 0) return alert('Thêm ít nhất 1 mục chi tiêu')

  try {
    if (editingExpenseGroupId) {
      await tripManager.updateExpenseGroup(editingExpenseGroupId, gName, payerId, items)
    } else {
      await tripManager.addExpenseGroup(gName, payerId, items)
    }
    addExpenseGroupForm.classList.add('hidden')
    editingExpenseGroupId = null
    updateUI()
  } catch (err) { alert('Lỗi khi lưu nhóm chi') }
}

syncBtn.onclick = async () => {
  if (tripManager.tripId) {
    syncBtn.textContent = '⌛ Đang cập nhật...'
    try {
      await tripManager.loadTrip(tripManager.tripId)
      updateUI()
    } finally { syncBtn.textContent = '🔄 Làm mới dữ liệu' }
  }
}

init()
